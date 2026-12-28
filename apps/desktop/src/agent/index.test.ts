/**
 * Source guards for the agent entry point.
 *
 * The behaviours behind these rules are tested against `turn.ts` /
 * `session-request.ts`; this file only stops a future edit from bypassing them.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "index.ts"), "utf8");

/** The `class AgentHost { ... }` body, without the module-level code after it. */
function classBody(): string {
  const start = source.indexOf("class AgentHost {");
  const end = source.indexOf("\nconst host = new AgentHost()");
  if (start === -1 || end === -1) throw new Error("cannot locate the AgentHost class");
  return source.slice(start, end);
}

function restartBody(): string {
  const body = classBody();
  const start = body.indexOf("private async restart(");
  const end = body.indexOf("  dispose(): void {", start);
  if (start === -1 || end === -1) throw new Error("cannot locate restart()");
  return body.slice(start, end);
}

describe("agent entry: 密钥更新不重启就生效", () => {
  it("reloadKeys 写环境变量、重读每个会话的模型、补上没有模型的会话、先发状态再发模型列表", () => {
    const body = classBody();
    const start = body.indexOf("async reloadKeys(");
    expect(start).toBeGreaterThan(-1);
    const reload = body.slice(start, body.indexOf("\n  }", start));
    expect(reload).toContain("applyKeyEnv(env, process.env)");
    expect(reload).toContain("reloadModelRuntimes(");
    expect(reload).toContain("this.pool.entries()");
    expect(reload).toContain("entry.session.modelRuntime");
    expect(reload).toContain("await this.refreshModels()");
    expect(reload).toContain("fillMissingModels(");
    expect(reload.indexOf("fillMissingModels(")).toBeGreaterThan(reload.indexOf("await this.refreshModels()"));
    expect(reload).toContain("this.emitState()");
    expect(reload).toContain('this.post({ type: "models", models: this.models })');
    expect(reload.indexOf("this.emitState()")).toBeLessThan(
      reload.indexOf('this.post({ type: "models", models: this.models })'),
    );
  });

  it("在交给 host.handle 之前先判 set-keys", () => {
    const tail = source.slice(source.indexOf("process.parentPort.on(\"message\""));
    expect(tail).toContain("isSetKeysMessage(event.data)");
    expect(tail).toContain("host.reloadKeys(event.data.env)");
    expect(tail.indexOf("isSetKeysMessage(")).toBeLessThan(tail.indexOf("host.handle("));
  });

  it("单个请求出错和 uncaughtException 发 error，只有 host.start 失败仍发 fatal", () => {
    const tail = source.slice(source.indexOf('process.parentPort.on("message"'));
    const reloadCatchStart = tail.indexOf("host.reloadKeys(event.data.env).catch(");
    const handleStart = tail.indexOf("host.handle(event.data).catch(");
    const startCatch = tail.indexOf("host.start().then(gate.open).catch(");
    const uncaught = tail.indexOf('process.on("uncaughtException"');
    expect(reloadCatchStart).toBeGreaterThan(-1);
    expect(handleStart).toBeGreaterThan(reloadCatchStart);
    expect(startCatch).toBeGreaterThan(handleStart);
    expect(uncaught).toBeGreaterThan(startCatch);
    const reloadCatch = tail.slice(reloadCatchStart, handleStart);
    const handleCatch = tail.slice(handleStart, startCatch);
    const startBlock = tail.slice(startCatch, uncaught);
    const uncaughtBlock = tail.slice(uncaught);
    for (const block of [reloadCatch, handleCatch, uncaughtBlock]) {
      expect(block).toContain('type: "error"');
      expect(block).not.toContain('type: "fatal"');
    }
    expect(startBlock).toContain('type: "fatal"');
  });

  it("启动完成前的请求先排队，回「会话已打开」时只报自己打开的那个", () => {
    const tail = source.slice(source.indexOf('process.parentPort.on("message"'));
    expect(tail.indexOf("gate.run(")).toBeLessThan(tail.indexOf("host.handle("));
    expect(classBody()).toContain("sessionFile: opened");
    expect(restartBody()).toContain("return session.sessionFile ?? null");
  });

  it("setModel 委托给 model-control 的 applyModel", () => {
    const body = classBody();
    const setModel = body.slice(body.indexOf("private async setModel("), body.indexOf("private setThinkingLevel("));
    expect(setModel).toContain("applyModel(session, provider, id)");
    expect(setModel.indexOf("applyModel(")).toBeLessThan(setModel.indexOf("this.emitState()"));
  });
});

describe("agent entry: every posted event carries a session id", () => {
  it("has exactly one wrapper that stamps withSessionId", () => {
    const body = classBody();
    const wrappers = body.match(/private post\(message: AgentToHostEvent\)/g) ?? [];
    expect(wrappers).toHaveLength(1);
    expect(body).toContain("withSessionId(message, this.pool.active?.session.sessionId ?? null)");
  });

  it("never calls the module-level post from inside the class", () => {
    const body = classBody();
    // The wrapper is the only place the bare `post(` may appear (its own
    // declaration plus the call inside it); everything else must go through it.
    const withoutWrapper = body.replace(/private post\(message: AgentToHostEvent\): void \{[^}]*\}/, "");
    expect(withoutWrapper).not.toMatch(/(^|[^.\w])post\(/m);
  });

  it("posts state with the session id in the snapshot", () => {
    const snapshot = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "snapshot.ts"), "utf8");
    expect(snapshot).toContain("sessionId: session?.sessionId ?? null");
  });
});

describe("agent entry: a switch keeps the other sessions alive", () => {
  it("reuses a pooled session file before building a new session", () => {
    const restart = restartBody();
    expect(restart).toContain("this.pool.findByFile(");
    expect(restart.indexOf("this.pool.findByFile(")).toBeLessThan(restart.indexOf("createXuegenSession("));
  });

  it("never stops or disposes a session on a switch", () => {
    const restart = restartBody();
    expect(restart).not.toContain("stopSessionForRestart");
    expect(restart).not.toContain("dispose(");
    expect(restart).toContain("this.pool.activate(");
  });

  it("subscribes each session exactly once, through entry.ts", () => {
    const body = classBody();
    expect(body).not.toContain("session.subscribe(");
    expect(body).toContain("this.attach(session, role)");
    const entry = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "entry.ts"), "utf8");
    expect(entry.match(/session\.subscribe\(/g) ?? []).toHaveLength(1);
  });

  it("disposes the whole pool when the host is disposed", () => {
    const body = classBody();
    const dispose = body.slice(body.indexOf("  dispose(): void {"));
    expect(dispose).toContain("this.pool.disposeAll()");
  });
});

describe("agent entry: only the active session reaches the window", () => {
  it("checks the entry against the active one before posting its events", () => {
    const body = classBody();
    const handler = body.slice(body.indexOf("private handleEvent("), body.indexOf("private turnDeps("));
    const check = handler.indexOf("entry === this.pool.active");
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(handler.indexOf("this.post(message)"));
  });

  it("feeds every session's events to its asked-card recorder before filtering to the active one", () => {
    const body = classBody();
    const handler = body.slice(body.indexOf("private handleEvent("), body.indexOf("private turnDeps("));
    expect(handler).toContain("entry.asked.handleEvent(entry.session, event)");
    expect(handler.indexOf("entry.asked.handleEvent(")).toBeLessThan(
      handler.indexOf("entry === this.pool.active"),
    );
  });

  it("gives the turn deps the active session's asked-card recorder", () => {
    const body = classBody();
    const turnDeps = body.slice(body.indexOf("private turnDeps("), body.indexOf("async handle("));
    expect(turnDeps).toContain("asked: this.pool.active?.asked ?? null");
  });

  it("settles the pool and reports the answering sessions after a turn", () => {
    const body = classBody();
    const handler = body.slice(body.indexOf("private handleEvent("), body.indexOf("private turnDeps("));
    expect(handler).toContain('event.type === "agent_settled") this.pool.settle(');
    expect(handler).toContain('event.type === "agent_start" || event.type === "agent_settled"');
    expect(handler).toContain("this.emitBusySessions()");
  });
});

describe("agent entry: session-scoped requests go through the stale check", () => {
  it("routes prompt, compact, abort, and retract through runSessionRequest", () => {
    const body = classBody();
    expect(body).toContain('case "compact":\n      case "abort":\n      case "retract": {');
    expect(body).toContain("await runSessionRequest(this.turnDeps(), message)");
    expect(body.match(/runSessionRequest\(this\.turnDeps\(\), message\)/g) ?? []).toHaveLength(2);
  });

  it("refuses a prompt when the pool is already answering the maximum", () => {
    const body = classBody();
    const prompt = body.slice(body.indexOf('case "prompt":'), body.indexOf('case "compact":'));
    expect(prompt).toContain("this.pool.canStartAnother(");
    expect(prompt.indexOf("this.pool.canStartAnother(")).toBeLessThan(prompt.indexOf("runSessionRequest("));
    expect(prompt).toContain("已有 4 个会话在回答");
  });

  it("rebuilds the transcript cache and resends history after a rewind", () => {
    const body = classBody();
    expect(body).toContain(
      "refreshHistory: (tail) => {\n        this.refreshHistory(tail);\n        this.broadcast();\n      },",
    );
  });
});
