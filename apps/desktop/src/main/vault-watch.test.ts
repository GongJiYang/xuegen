// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type * as NodeFs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentToHostMessage } from "../shared/protocol.js";
import { isIgnoredVaultPath, isVaultWriteTool, startVaultWatch, watchVault, createVaultChangeGate } from "./vault-watch.js";

const fsMock = vi.hoisted(() => ({ failWatch: false, root: null as string | null }));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof NodeFs>();
  const watch = ((...args: unknown[]): unknown => {
    if (fsMock.failWatch) throw Object.assign(new Error("recursive watch unsupported"), {
      code: "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM",
    });
    return (actual.watch as (...inner: unknown[]) => unknown)(...args);
  }) as unknown as typeof actual.watch;
  return { ...actual, watch };
});

vi.mock("./data/vault.js", () => ({ readVaultRoot: () => fsMock.root, generatedDir: () => "" }));

const DEBOUNCE_MS = 1000;
const SETTLE_MS = 1500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForCall(spy: { mock: { calls: unknown[][] } }, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (spy.mock.calls.length === 0 && Date.now() < deadline) await sleep(20);
}

async function writeUntilCalled(root: string, spy: { mock: { calls: unknown[][] } }, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let attempt = 0;
  while (spy.mock.calls.length === 0 && Date.now() < deadline) {
    writeFileSync(join(root, "wiki", "courses", `a${attempt}.md`), "a");
    attempt += 1;
    await waitForCall(spy, DEBOUNCE_MS + 500);
  }
}

let dir: string | null = null;

function makeVault(): string {
  dir = mkdtempSync(join(tmpdir(), "xuegen-vault-watch-"));
  mkdirSync(join(dir, "wiki", "courses"), { recursive: true });
  mkdirSync(join(dir, "wiki", "_generated"), { recursive: true });
  mkdirSync(join(dir, ".jj", "repo"), { recursive: true });
  return dir;
}

beforeEach(() => {
  fsMock.failWatch = false;
  fsMock.root = null;
});

afterEach(() => {
  vi.useRealTimers();
  if (dir !== null) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("isIgnoredVaultPath", () => {
  it("忽略版本库、Obsidian、依赖与生成目录", () => {
    expect(isIgnoredVaultPath(".jj/working_copy/commit")).toBe(true);
    expect(isIgnoredVaultPath(".git/index")).toBe(true);
    expect(isIgnoredVaultPath(".obsidian/workspace.json")).toBe(true);
    expect(isIgnoredVaultPath("node_modules/pkg/index.js")).toBe(true);
    expect(isIgnoredVaultPath("wiki/_generated/courses.md")).toBe(true);
    expect(isIgnoredVaultPath("wiki/node_modules/x/y.md")).toBe(true);
  });

  it("忽略编辑器临时文件", () => {
    expect(isIgnoredVaultPath("wiki/index.md~")).toBe(true);
    expect(isIgnoredVaultPath("wiki/.index.md.swp")).toBe(true);
    expect(isIgnoredVaultPath("wiki/_generated/board.tmp")).toBe(true);
    expect(isIgnoredVaultPath("wiki\\courses\\week.tmp")).toBe(true);
    expect(isIgnoredVaultPath("wiki/canvases/.2026-12-22-01.lock")).toBe(true);
    expect(isIgnoredVaultPath("wiki/canvases/.canvas.lock")).toBe(true);
  });

  it("库里的正常文件算变化", () => {
    expect(isIgnoredVaultPath("wiki/courses/epp.md")).toBe(false);
    expect(isIgnoredVaultPath("./wiki/index.md")).toBe(false);
    expect(isIgnoredVaultPath(null)).toBe(false);
  });
});

describe("createVaultChangeGate", () => {
  it("连着的几次变化合并成一次回调", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const gate = createVaultChangeGate(onChange, 500);
    gate.handle("wiki/courses/a.md");
    gate.handle("wiki/courses/b.md");
    gate.handle("wiki/index.md");
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(onChange).toHaveBeenCalledTimes(1);
    gate.stop();
  });

  it("隔开防抖窗口的两次变化各回调一次", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const gate = createVaultChangeGate(onChange, 500);
    gate.handle("wiki/courses/a.md");
    vi.advanceTimersByTime(500);
    gate.handle("wiki/courses/b.md");
    vi.advanceTimersByTime(500);
    expect(onChange).toHaveBeenCalledTimes(2);
    gate.stop();
  });

  it("stop 之后待发的那次不再回调", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const gate = createVaultChangeGate(onChange, 500);
    gate.handle("wiki/courses/a.md");
    gate.stop();
    vi.advanceTimersByTime(2000);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("一批变化全是画布文件时回调 canvas 范围，混了别的照旧回调全部", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const gate = createVaultChangeGate(onChange, 500);
    gate.handle("wiki/canvases/a.canvas");
    gate.handle("wiki/canvases/b.canvas");
    vi.advanceTimersByTime(500);
    expect(onChange).toHaveBeenLastCalledWith("canvas");
    gate.handle("wiki/canvases/a.canvas");
    gate.handle("wiki/index.md");
    vi.advanceTimersByTime(500);
    expect(onChange.mock.calls.at(-1)).toEqual([]);
    gate.handle("wiki/canvases/a.canvas");
    gate.handle("wiki/canvases/notes.txt");
    vi.advanceTimersByTime(500);
    expect(onChange).toHaveBeenLastCalledWith("canvas");
    gate.handle("wiki/canvases/a.canvas");
    gate.handle(null);
    vi.advanceTimersByTime(500);
    expect(onChange.mock.calls.at(-1)).toEqual([]);
    gate.stop();
  });

  it(".jj、wiki/_generated、临时文件与目录事件都不回调", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const gate = createVaultChangeGate(onChange, 500, (relative) => relative === "wiki");
    gate.handle("wiki");
    gate.handle(".jj");
    gate.handle(".jj/repo/commit");
    gate.handle("wiki/_generated/courses.md");
    gate.handle("wiki/index.md~");
    gate.handle("wiki/index.md.tmp");
    vi.advanceTimersByTime(2000);
    expect(onChange).not.toHaveBeenCalled();
    gate.stop();
  });
});

describe("startVaultWatch", () => {
  it("写一个文件后最终至少回调一次", async () => {
    const root = makeVault();
    const onChange = vi.fn();
    const stop = startVaultWatch(root, onChange, DEBOUNCE_MS);
    try {
      await writeUntilCalled(root, onChange);
      expect(onChange).toHaveBeenCalled();
    } finally {
      stop();
    }
  }, 15_000);

  it("fs.watch 抛错时返回的 stop 可调用、不崩", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    fsMock.failWatch = true;
    const root = makeVault();
    const onChange = vi.fn();
    const stop = startVaultWatch(root, onChange);
    expect(() => stop()).not.toThrow();
    expect(onChange).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe("watchVault", () => {
  it("库根为 null 时不监听，之后换了库根才开监听", async () => {
    const root = makeVault();
    const onChange = vi.fn();
    const resync = watchVault(onChange, DEBOUNCE_MS);
    writeFileSync(join(root, "wiki", "courses", "a.md"), "a");
    await sleep(SETTLE_MS);
    expect(onChange).not.toHaveBeenCalled();
    fsMock.root = root;
    resync();
    for (let attempt = 0; attempt < 5 && onChange.mock.calls.length === 0; attempt += 1) {
      writeFileSync(join(root, "wiki", "courses", `b${attempt}.md`), "b");
      await sleep(SETTLE_MS);
    }
    expect(onChange).toHaveBeenCalled();
  }, 15_000);
});

describe("isVaultWriteTool", () => {
  it("只有写库工具调用成功才算库变了", () => {
    const close: AgentToHostMessage = {
      type: "tool-call",
      messageId: "m1",
      call: { toolCallId: "c1", toolName: "course_close", argsSummary: "", status: "success" },
    };
    const running: AgentToHostMessage = {
      ...close,
      call: { ...close.call, status: "running" },
    };
    const read: AgentToHostMessage = {
      type: "tool-call",
      messageId: "m2",
      call: { toolCallId: "c2", toolName: "book_pages", argsSummary: "", status: "success" },
    };
    expect(isVaultWriteTool(close)).toBe(true);
    expect(isVaultWriteTool(running)).toBe(false);
    expect(isVaultWriteTool(read)).toBe(false);
    expect(isVaultWriteTool({ type: "vault-changed" })).toBe(false);
  });
});
