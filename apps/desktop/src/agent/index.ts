/**
 * Runs inside an Electron `utilityProcess`, so a crash here never takes down the
 * window; the main process restarts it. It talks to the host by posting
 * `AgentToHostMessage` values on the process messaging channel and receives
 * `HostToAgentMessage` values on it.
 */

import { convertToLlm, serializeConversation, type AgentSession, type AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type {
  AgentToHostEvent,
  AgentToHostMessage,
  HostToAgentMessage,
  ModelListPayload,
  SessionRole,
  SessionStatePayload,
  ThinkingLevel,
} from "../shared/protocol.js";
import { assertNever, sessionRoleOrFree } from "../shared/protocol.js";
import { createXuegenSession, findModel, listAvailableModels, listCommands } from "./session.js";
import { mapPiEvent } from "./event-mapper.js";
import { createEntry, refreshEntryHistory, type Entry } from "./entry.js";
import { SessionPool } from "./pool.js";
import { sessionState } from "./snapshot.js";
import { withSessionId } from "./session-request.js";
import { runSessionRequest, type TurnDeps } from "./turn.js";
import { createTurnDeps } from "./turn-deps.js";
import { runExercise } from "./exercise.js";
import { sessionComplete } from "./exercise-complete.js";
import { runRouteRead } from "./route-read.js";
import { routeReadDeps } from "./route-read-io.js";
import { RunLog, runContextOf } from "./run-log-file.js";
import { resolveHome } from "./environment.js";
import { readVaultRoot } from "./guard/facts.js";
import type { ExerciseRequest } from "../shared/exercise.js";
import type { RouteReadRequest } from "../shared/route-read.js";

/**
 * Electron `utilityProcess` global, present only inside the agent process.
 * `parentPort` is added by Electron and is not part of the Node typings.
 */
declare const process: NodeJS.Process & {
  parentPort: {
    postMessage(message: AgentToHostMessage): void;
    on(event: "message", listener: (message: { data: HostToAgentMessage }) => void): void;
  };
};

/** Post a message that belongs to no session (startup and crash reports). */
function post(message: AgentToHostMessage): void {
  process.parentPort.postMessage(message);
}

class AgentHost {
  private readonly pool = new SessionPool<Entry>();
  private idCounter = 0;
  private cwd = "";
  private models: ModelListPayload = { models: [] };
  private readonly runLog = new RunLog(resolveHome());

  /** Post an event stamped with the session it belongs to. */
  private post(message: AgentToHostEvent): void {
    post(withSessionId(message, this.pool.active?.session.sessionId ?? null));
  }

  async start(): Promise<void> {
    const { session, cwd, role, modelFallbackMessage } = await createXuegenSession({ continueRecent: true });
    this.cwd = cwd;
    this.attach(session, role);

    const { models, reason } = await listAvailableModels(session);
    this.models = reason === undefined ? { models } : { models, reason };
    this.refreshHistory();

    this.broadcast();
    this.emitContextUsage();
    this.post({ type: "agent-status", status: "ready" });

    // Warnings are user-facing; post them after the ready snapshot so the UI has state.
    if (modelFallbackMessage) this.post({ type: "error", error: `会话以不同模型恢复：${modelFallbackMessage}` });
    if (models.length === 0) {
      this.post({ type: "error", error: "未登录或无可用模型。请先在终端运行 xuegen 并执行 /login。" });
    }
  }

  private attach(session: AgentSession, role: SessionRole): Entry {
    const entry = createEntry(session, role, (target, event) => this.handleEvent(target, event));
    this.pool.activate(entry);
    return entry;
  }

  /** Send the full current snapshot, so late subscribers lose nothing. */
  private broadcast(): void {
    this.post({ type: "ready", state: this.snapshot(), models: this.models });
    const history = this.pool.active?.history ?? { messages: [], notes: [] };
    this.post({ type: "history", messages: history.messages, notes: history.notes });
  }

  private snapshot(): SessionStatePayload {
    return sessionState({
      session: this.pool.active?.session ?? null,
      cwd: this.cwd,
      role: this.pool.active?.role ?? { kind: "free" },
      queuedFollowUps: this.pool.active?.mapperState.queuedFollowUps ?? 0,
    });
  }

  private emitState(): void {
    this.post({ type: "state", state: this.snapshot() });
  }

  private nextId = (prefix: string): string => {
    this.idCounter += 1;
    return `${prefix}-${Date.now()}-${this.idCounter}`;
  };

  private refreshHistory(): void {
    const entry = this.pool.active;
    if (entry) refreshEntryHistory(entry, this.nextId);
  }

  /** Report the session's current estimated context usage, when available. */
  private emitContextUsage(): void {
    const usage = this.pool.active?.session.getContextUsage();
    if (!usage) return;
    this.post({
      type: "context-usage",
      tokens: usage.tokens,
      contextWindow: usage.contextWindow,
      percent: usage.percent,
    });
  }

  private emitBusySessions(): void {
    this.post({ type: "busy-sessions", sessionFiles: this.pool.streamingFiles() });
  }

  private handleEvent(entry: Entry, event: AgentSessionEvent): void {
    this.runLog.onEvent(event, runContextOf(entry.session, entry.role));
    const mapped = mapPiEvent(entry.mapperState, event, this.nextId);
    entry.mapperState = mapped.state;
    if (entry === this.pool.active) {
      for (const message of mapped.messages) this.post(message);
      if (mapped.stateChanged) this.emitState();
      if (event.type === "agent_settled" || event.type === "compaction_end") this.emitContextUsage();
    }
    if (event.type === "agent_settled") this.pool.settle(entry.session.sessionId);
    if (event.type === "agent_start" || event.type === "agent_settled") this.emitBusySessions();
  }

  /** The dependencies a session-scoped request needs from the host. */
  private turnDeps(): TurnDeps {
    return createTurnDeps({
      session: this.pool.active?.session ?? null,
      post: (event) => this.post(event),
      nextId: this.nextId,
      emitState: () => this.emitState(),
      refreshHistory: () => {
        this.refreshHistory();
        this.broadcast();
      },
      historyMessages: () => this.pool.active?.history.messages ?? [],
      setHistoryMessages: (messages) => {
        const entry = this.pool.active;
        if (entry) entry.history = { ...entry.history, messages };
      },
    });
  }

  async handle(message: HostToAgentMessage): Promise<void> {
    switch (message.type) {
      case "init": {
        // A renderer (re)load asks for the transcript: rebuild it from the
        // session, since replies streamed since startup are not in the cache.
        this.refreshHistory();
        this.broadcast();
        this.emitContextUsage();
        return;
      }
      case "prompt": {
        const active = this.pool.active;
        if (active && !this.pool.canStartAnother(active.session.sessionId)) {
          this.post({ type: "error", error: "已有 4 个会话在回答，等一个答完再发。" });
          return;
        }
        await runSessionRequest(this.turnDeps(), message);
        return;
      }
      case "compact":
      case "abort":
      case "retract": {
        await runSessionRequest(this.turnDeps(), message);
        return;
      }
      case "new-session": {
        await this.restart({ continueRecent: false, role: sessionRoleOrFree(message.role) });
        return;
      }
      case "continue-session": {
        await this.restart({ continueRecent: true });
        return;
      }
      case "open-session": {
        // An absent role is not passed down: the guard then infers the role
        // from the session file's own hints (opening marker, remembered maps).
        await this.restart(
          message.sessionFile
            ? { continueRecent: false, sessionFile: message.sessionFile, role: message.role }
            : { continueRecent: false, role: message.role },
        );
        this.post({
          type: "session-opened",
          requestId: message.requestId,
          sessionFile: this.pool.active?.session.sessionFile ?? null,
        });
        return;
      }
      case "set-model": {
        await this.setModel(message.provider, message.id);
        return;
      }
      case "set-thinking-level": {
        this.setThinkingLevel(message.level);
        return;
      }
      case "list-models": {
        if (!this.pool.active) return;
        await this.refreshModels();
        this.post({ type: "models", models: this.models });
        return;
      }
      case "list-commands": {
        const active = this.pool.active;
        if (!active) return;
        // Filter at query time so a toggled skill is reflected on the next call;
        // the renderer sends the current `disabledSkills` with each request.
        this.post({ type: "commands", commands: listCommands(active.session, message.disabledSkills, active.role) });
        return;
      }
      case "exercise": {
        // Grading runs beside an ongoing lesson: do not await it, or a long
        // exercise call would block the conversation stream behind it.
        void this.exercise(message);
        return;
      }
      case "route-read": {
        void this.routeRead(message);
        return;
      }
      default:
        assertNever(message);
    }
  }

  /** Answer an exercise request with one model call outside the session transcript. */
  private async exercise(request: ExerciseRequest): Promise<void> {
    const session = this.pool.active?.session;
    if (!session || (request.sessionId !== undefined && request.sessionId !== session.sessionId)) {
      this.post({ type: "exercise-reply", requestId: request.requestId, ok: false, error: "会话已切换" });
      return;
    }
    const reply = await runExercise(request, {
      transcript: () => serializeConversation(convertToLlm(session.messages)),
      complete: sessionComplete(session),
    });
    this.post(reply);
  }

  private async routeRead(request: RouteReadRequest): Promise<void> {
    const session = this.pool.active?.session;
    if (!session) {
      this.post({ type: "route-read-reply", requestId: request.requestId, ok: false, error: "会话尚未就绪" });
      return;
    }
    const vault = readVaultRoot(resolveHome());
    if (vault === null) {
      this.post({ type: "route-read-reply", requestId: request.requestId, ok: false, error: "还没有设置学习库" });
      return;
    }
    this.post(await runRouteRead(request, routeReadDeps(session, vault)));
  }

  /** Fetch the full model list, with a reason when it is empty (B6). */
  private async refreshModels(): Promise<void> {
    const session = this.pool.active?.session;
    if (!session) return;
    const { models, reason } = await listAvailableModels(session);
    this.models = reason === undefined ? { models } : { models, reason };
  }

  private async setModel(provider: string, id: string): Promise<void> {
    const session = this.pool.active?.session;
    if (!session) throw new Error("会话尚未就绪");
    const model = await findModel(session, provider, id);
    if (!model) {
      this.post({ type: "error", error: `找不到模型 ${provider}/${id}` });
      return;
    }
    // `persist: true` writes the choice to Pi's default provider/model, so the
    // next session starts on it (B4: the user's model choice must be remembered).
    await session.setModel(model, { persist: true });
    this.emitState();
  }

  /** Set the thinking level and remember it as the global default (B4). */
  private setThinkingLevel(level: ThinkingLevel): void {
    const session = this.pool.active?.session;
    if (!session) return;
    session.setThinkingLevel(level, { persist: true });
    this.emitState();
  }

  private async restart(options: {
    continueRecent: boolean;
    sessionFile?: string;
    role?: SessionRole | undefined;
  }): Promise<void> {
    const pooled =
      options.sessionFile === undefined ? undefined : this.pool.findByFile(options.sessionFile);
    if (pooled) {
      this.pool.activate(pooled);
      this.refreshHistory();
      this.broadcast();
      this.emitContextUsage();
      return;
    }

    const { session, cwd, role } = await createXuegenSession({
      continueRecent: options.continueRecent,
      ...(options.sessionFile !== undefined ? { sessionFile: options.sessionFile } : {}),
      ...(options.role !== undefined ? { role: options.role } : {}),
    });
    this.cwd = cwd;
    this.attach(session, role);

    this.post({ type: "models-changed" });
    await this.refreshModels();
    this.refreshHistory();
    this.broadcast();
    this.emitContextUsage();
  }

  dispose(): void {
    this.pool.disposeAll();
  }
}

const host = new AgentHost();

process.parentPort.on("message", (event) => {
  void host.handle(event.data).catch((error) => {
    post({ type: "fatal", error: error instanceof Error ? error.message : String(error) });
  });
});

host.start().catch((error) => {
  post({ type: "fatal", error: error instanceof Error ? error.message : String(error) });
});

process.on("uncaughtException", (error) => {
  post({ type: "fatal", error: error.message });
});
