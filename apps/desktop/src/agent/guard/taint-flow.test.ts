import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type { SessionRole } from "../../shared/protocol.js";
import type { SandboxRunner } from "../sandbox/runner.js";
import { createGuardExtension } from "./extension.js";
import { nodePathFacts } from "./facts.js";
import { createTaint, taintReason, type Taint } from "./taint.js";
import { createUntrustedExtension } from "./untrusted.js";

const temporary: string[] = [];

afterEach(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

interface ToolCallEvent {
  type: "tool_call";
  toolCallId: string;
  toolName: string;
  input: Record<string, unknown>;
}

interface ToolResultEvent {
  type: "tool_result";
  toolCallId: string;
  toolName: string;
  input: Record<string, unknown>;
  content: Array<{ type: string; text?: string }>;
  isError: boolean;
}

interface ContentResult {
  content?: Array<{ type: string; text?: string }>;
}

interface CallResult extends ContentResult {
  block?: boolean;
  reason?: string;
}

interface Flow {
  taint: Taint;
  call(toolCallId: string, toolName: string, input: Record<string, unknown>): Promise<CallResult | undefined>;
  result(
    toolCallId: string,
    toolName: string,
    input: Record<string, unknown>,
    options?: { isError?: boolean; text?: string },
  ): Promise<ContentResult | undefined>;
  start(): void;
}

const RAW_RULE = `(deny file-write* (subpath "/vault/raw/books"))`;

function clearSecretEnv(): void {
  for (const name of Object.keys(process.env)) {
    if (/(API_KEY|_TOKEN|_SECRET|SECRET_KEY|PASSWORD|ACCESS_KEY)$/i.test(name)) vi.stubEnv(name, "");
  }
}

function sandbox(): SandboxRunner {
  return {
    async wrap(command) {
      return `sandbox-exec -p '(version 1)${RAW_RULE}' /bin/bash -c ${JSON.stringify(command)}`;
    },
    annotate(_commandId, stderr) {
      return stderr;
    },
    async reset() {},
  };
}

function flow(options: { sandbox?: SandboxRunner; taint?: Taint; role?: SessionRole } = {}): Flow {
  const base = mkdtempSync(join(tmpdir(), "xuegen-taint-flow-"));
  temporary.push(base);
  const vault = join(base, "vault");
  const workspace = join(base, "workspace");
  const home = join(base, "home");
  mkdirSync(join(vault, "raw", "books"), { recursive: true });
  mkdirSync(join(workspace, "references"), { recursive: true });
  mkdirSync(home, { recursive: true });
  const taint = options.taint ?? createTaint();
  const role = options.role ?? { kind: "course", slug: "ctm" };
  const handlers = new Map<string, Array<(event: unknown) => unknown>>();
  const pi = {
    on(name: string, callback: (event: unknown) => unknown) {
      const list = handlers.get(name) ?? [];
      list.push(callback);
      handlers.set(name, list);
      return () => {};
    },
  };
  const guard = createGuardExtension({
    role: () => role,
    sessionId: () => "session-1",
    roots: { vault, workspace, home, repo: "/repo" },
    home,
    cwd: workspace,
    facts: nodePathFacts(),
    exists: () => false,
    taint,
    ...(options.sandbox !== undefined ? { sandbox: options.sandbox } : {}),
  });
  const untrusted = createUntrustedExtension(taint);
  for (const factory of [guard, untrusted]) {
    factory(pi as unknown as Parameters<ExtensionFactory>[0]);
  }
  return {
    taint,
    async call(toolCallId, toolName, input) {
      const event: ToolCallEvent = { type: "tool_call", toolCallId, toolName, input };
      let verdict: CallResult | undefined;
      for (const handler of handlers.get("tool_call") ?? []) {
        const value = (await handler(event)) as CallResult | undefined;
        if (value !== undefined) {
          verdict = value;
          if (value.block) return verdict;
        }
      }
      return verdict;
    },
    async result(toolCallId, toolName, input, resultOptions = {}) {
      const event: ToolResultEvent = {
        type: "tool_result",
        toolCallId,
        toolName,
        input,
        content: [{ type: "text", text: resultOptions.text ?? "ok" }],
        isError: resultOptions.isError ?? false,
      };
      let modified: ContentResult | undefined;
      for (const handler of handlers.get("tool_result") ?? []) {
        const value = (await handler(event)) as ContentResult | undefined;
        if (value?.content !== undefined) {
          event.content = value.content;
          modified = value;
        }
      }
      return modified;
    },
    start() {
      for (const handler of handlers.get("agent_start") ?? []) {
        handler({ type: "agent_start" });
      }
    },
  };
}

describe("taint flow — 开着沙盒时按原命令判断（#595）", () => {
  it("开着沙盒跑普通命令：不包标记、marked 为 null、course_close 不被 taint 拒", async () => {
    const f = flow({ sandbox: sandbox() });
    const input = { command: "wc -l references/*.md" };
    expect(await f.call("1", "bash", input)).toBeUndefined();
    expect(String(input.command)).toContain("raw/books");
    const result = await f.result("1", "bash", input);
    expect(result?.content?.[0]?.text ?? "").not.toContain("<外来资料");
    expect(f.taint.marked).toBeNull();
    expect(await f.call("2", "course_close", { action: "stage", slug: "ctm" })).toBeUndefined();
  });

  it("开着沙盒跑 cat raw/：包标记、marked 有值、course_close 被 taint 拒", async () => {
    const f = flow({ sandbox: sandbox() });
    const input = { command: "cat raw/books/a.md" };
    expect(await f.call("1", "bash", input)).toBeUndefined();
    const result = await f.result("1", "bash", input);
    expect(result?.content?.[0]?.text).toContain('<外来资料 来源="命令输出的外来文本">');
    expect(f.taint.marked).toBe("命令输出的外来文本");
    const close = await f.call("2", "course_close", { action: "stage", slug: "ctm" });
    expect(close?.block).toBe(true);
    expect(close?.reason).toBe(taintReason("命令输出的外来文本"));
  });

  it("并行两条结果倒序返回：只有 cat raw/ 那条标记", async () => {
    const f = flow({ sandbox: sandbox() });
    const normal = { command: "wc -l references/*.md" };
    const raw = { command: "cat raw/books/a.md" };
    expect(await f.call("a", "bash", normal)).toBeUndefined();
    expect(await f.call("b", "bash", raw)).toBeUndefined();
    const rawResult = await f.result("b", "bash", raw);
    expect(rawResult?.content?.[0]?.text).toContain("<外来资料");
    const normalResult = await f.result("a", "bash", normal);
    expect(normalResult).toBeUndefined();
    expect(f.taint.marked).toBe("命令输出的外来文本");
    expect(f.taint.commands.size).toBe(0);
  });

  it("出错的结果也删掉原命令记录且不标记", async () => {
    const f = flow({ sandbox: sandbox() });
    const input = { command: "cat raw/books/a.md" };
    expect(await f.call("e", "bash", input)).toBeUndefined();
    expect(f.taint.commands.has("e")).toBe(true);
    const result = await f.result("e", "bash", input, { isError: true, text: "No such file" });
    expect(f.taint.commands.has("e")).toBe(false);
    expect(f.taint.marked).toBeNull();
    expect(result?.content?.[0]?.text ?? "").not.toContain("<外来资料");
  });

  it("没接沙盒、环境里有密钥变量：仍按原命令判断", async () => {
    clearSecretEnv();
    vi.stubEnv("X_API_KEY", "sk");
    const normal = flow();
    const normalInput = { command: "wc -l references/*.md" };
    expect(await normal.call("1", "bash", normalInput)).toBeUndefined();
    expect(normalInput.command).toBe("unset X_API_KEY; wc -l references/*.md");
    expect(await normal.result("1", "bash", normalInput)).toBeUndefined();
    expect(normal.taint.marked).toBeNull();

    const raw = flow();
    const rawInput = { command: "cat raw/books/a.md" };
    expect(await raw.call("2", "bash", rawInput)).toBeUndefined();
    expect(rawInput.command).toBe("unset X_API_KEY; cat raw/books/a.md");
    const rawResult = await raw.result("2", "bash", rawInput);
    expect(rawResult?.content?.[0]?.text).toContain("<外来资料");
    expect(raw.taint.marked).toBe("命令输出的外来文本");
  });

  it("取不到原命令时照旧按 event.input 判断", async () => {
    const f = flow({ sandbox: sandbox() });
    const rewritten = {
      command: `sandbox-exec -p '(version 1)${RAW_RULE}' /bin/bash -c "wc -l references/*.md"`,
    };
    const result = await f.result("missing", "bash", rewritten);
    expect(result?.content?.[0]?.text).toContain("<外来资料");
    expect(f.taint.marked).toBe("命令输出的外来文本");
  });

  it("沙盒起不来时 commands 不留记录；agent_start 清空 commands", async () => {
    const failing: SandboxRunner = {
      async wrap() {
        throw new Error("sandbox-exec 起不来");
      },
      annotate(_commandId, stderr) {
        return stderr;
      },
      async reset() {},
    };
    const failed = flow({ sandbox: failing });
    const verdict = await failed.call("fail", "bash", { command: "echo hi" });
    expect(verdict?.block).toBe(true);
    expect(failed.taint.commands.size).toBe(0);

    const f = flow({ sandbox: sandbox() });
    const input = { command: "wc -l references/*.md" };
    expect(await f.call("deny", "bash", { command: "cat ~/.ssh/id_ed25519" })).toMatchObject({ block: true });
    expect(f.taint.commands.has("deny")).toBe(false);
    expect(await f.call("start-1", "bash", input)).toBeUndefined();
    expect(f.taint.commands.has("start-1")).toBe(true);
    f.start();
    expect(f.taint.commands.size).toBe(0);
  });
});
