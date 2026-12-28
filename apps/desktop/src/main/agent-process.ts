import { existsSync } from "node:fs";
import { utilityProcess, type UtilityProcess } from "electron";
import type { AgentToHostMessage, HostToAgentMessage } from "../shared/protocol.js";
import {
  isCompactionPayload,
  isContextUsagePayload,
  withValidRetry,
} from "../shared/protocol.js";
import type { SetKeysMessage } from "../shared/model-sources.js";
import { isBusySessionsEvent } from "../shared/busy-sessions.js";
import { findRepoRoot, resolveHome } from "../agent/environment.js";
import { isVaultWriteTool } from "./vault-watch.js";
import { electronCipher } from "./keys/electron-cipher.js";
import { keyEnv, readKeys } from "./keys/key-store.js";
import { planAgentExit, planAgentRestart } from "./agent-restart.js";
import { rememberResumeSession, resumeSessionEnv, type ResumeSession } from "./resume-session.js";

export interface AgentProcessDeps {
  entry: string;
  send(message: AgentToHostMessage): void;
}

export interface AgentProcessHandle {
  start(): void;
  restart(): { started: boolean };
  post(message: HostToAgentMessage | SetKeysMessage): void;
  quit(): void;
}

function messageWithValidRetry(event: AgentToHostMessage): AgentToHostMessage {
  if (event.type !== "message-start" && event.type !== "message-end") return event;
  if (event.message.retry === undefined) return event;
  return { ...event, message: withValidRetry(event.message) };
}

export function createAgentProcess(deps: AgentProcessDeps): AgentProcessHandle {
  let current: UtilityProcess | null = null;
  let restartCount = 0;
  let broken = false;
  let quitting = false;
  let resumeSession: ResumeSession | null = null;

  const start = (): void => {
    deps.send({ type: "agent-status", status: "starting" });
    if (!existsSync(deps.entry)) {
      deps.send({ type: "fatal", error: `未找到 agent 进程入口：${deps.entry}` });
      return;
    }

    let repoRoot: string | null = null;
    try {
      repoRoot = findRepoRoot();
    } catch (error) {
      deps.send({ type: "fatal", error: error instanceof Error ? error.message : String(error) });
      return;
    }

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ...keyEnv(readKeys(resolveHome(), electronCipher)),
      XUEGEN_REPO_ROOT: repoRoot,
    };
    delete env.XUEGEN_RESUME_SESSION;
    const resume = resumeSessionEnv(resumeSession);
    if (resume !== undefined) env.XUEGEN_RESUME_SESSION = resume;

    const child = utilityProcess.fork(deps.entry, [], {
      serviceName: "xuegen-agent",
      stdio: "pipe",
      env,
    });
    current = child;
    broken = false;

    child.on("message", (message: AgentToHostMessage) => {
      if (current !== child) return;
      if (message.type === "context-usage" && !isContextUsagePayload(message)) {
        console.error("[main] 收到非法上下文用量，已丢弃:", message);
        return;
      }
      if (message.type === "compaction" && !isCompactionPayload(message)) {
        console.error("[main] 收到非法压缩事件，已丢弃:", message);
        return;
      }
      if (message.type === "busy-sessions" && !isBusySessionsEvent(message)) {
        console.error("[main] 收到非法会话忙碌列表，已丢弃:", message);
        return;
      }
      resumeSession = rememberResumeSession(resumeSession, message);
      if (message.type === "fatal") broken = true;
      if (isVaultWriteTool(message)) deps.send({ type: "vault-changed" });
      if (message.type === "agent-status" && message.status === "ready") {
        restartCount = 0;
        broken = false;
      }
      deps.send(messageWithValidRetry(message));
    });

    child.stdout?.on("data", (chunk: Buffer) => process.stdout.write(`[agent] ${chunk}`));
    child.stderr?.on("data", (chunk: Buffer) => process.stderr.write(`[agent] ${chunk}`));

    child.on("exit", (code: number) => {
      const plan = planAgentExit({ current, exited: child, quitting, code, restartCount });
      if (plan.action === "ignore") return;
      current = null;
      broken = false;
      if (plan.action === "stopped") {
        deps.send({ type: "agent-status", status: "stopped" });
        return;
      }
      restartCount = plan.nextCount;
      deps.send({ type: "agent-status", status: "crashed" });
      if (plan.action === "restart") {
        deps.send({ type: "agent-status", status: "restarting" });
        start();
        return;
      }
      deps.send({ type: "fatal", error: "agent 进程反复退出，已停止自动重启。", gaveUp: true });
    });
  };

  const restart = (): { started: boolean } => {
    const plan = planAgentRestart({ running: current !== null, broken, quitting });
    if (plan.stop) {
      const previous = current;
      current = null;
      broken = false;
      previous?.kill();
    }
    if (!plan.start) return { started: false };
    restartCount = 0;
    start();
    return { started: true };
  };

  return {
    start,
    restart,
    post: (message) => current?.postMessage(message),
    quit: () => {
      quitting = true;
      current?.kill();
    },
  };
}
