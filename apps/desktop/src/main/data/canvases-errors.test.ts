// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  listCanvases: vi.fn(),
  readCanvas: vi.fn(),
  createCanvas: vi.fn(),
  patchCanvas: vi.fn(),
  trashCanvas: vi.fn(),
  listTrashedCanvases: vi.fn(),
  restoreCanvas: vi.fn(),
}));

vi.mock("../../agent/canvas-store.js", () => store);

import { handleDataRequest } from "./handler.js";

let dir: string | null = null;
const originalHome = process.env.XUEGEN_HOME;
const originalToday = process.env.XUEGEN_TODAY;
let log: ReturnType<typeof vi.spyOn>;

function errno(code: string): NodeJS.ErrnoException {
  const error = new Error(`${code}: permission denied, open '/vault/wiki/canvases/.a.lock'`) as NodeJS.ErrnoException;
  error.code = code;
  return error;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "xuegen-canvas-errors-"));
  const home = join(dir, "home");
  const vault = join(dir, "vault");
  mkdirSync(join(home, "trash", "canvases"), { recursive: true });
  mkdirSync(join(vault, "wiki", "canvases"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  process.env.XUEGEN_HOME = home;
  process.env.XUEGEN_TODAY = "2026-12-22";
  for (const fn of Object.values(store)) fn.mockReset();
  log = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  process.env.XUEGEN_HOME = originalHome;
  if (originalToday === undefined) delete process.env.XUEGEN_TODAY;
  else process.env.XUEGEN_TODAY = originalToday;
  log.mockRestore();
  if (dir !== null) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("画布数据通道的系统错误提示", () => {
  it.each([
    ["EACCES", "画布文件写不进去，看看这个文件夹是不是只读"],
    ["EPERM", "画布文件写不进去，看看这个文件夹是不是只读"],
    ["EROFS", "画布文件写不进去，看看这个文件夹是不是只读"],
    ["ENOSPC", "磁盘满了"],
    ["EIO", "画布文件现在读写不了"],
  ])("系统错误码 %s 转成「%s」，原始报错写进日志", async (code, message) => {
    const original = errno(code);
    store.readCanvas.mockImplementation(() => {
      throw original;
    });
    const result = await handleDataRequest({ kind: "canvas.read", id: "a" });
    expect(result).toEqual({ ok: false, code: "invalid-request", error: message });
    expect(log).toHaveBeenCalledWith("[main] 画布操作失败:", original.message, original);
  });

  it("自己抛的中文原因照旧", async () => {
    const original = new Error("找不到画布。");
    store.readCanvas.mockImplementation(() => {
      throw original;
    });
    const result = await handleDataRequest({ kind: "canvas.read", id: "a" });
    expect(result).toEqual({ ok: false, code: "invalid-request", error: "找不到画布。" });
    expect(log).toHaveBeenCalledWith("[main] 画布操作失败:", original.message, original);
  });

  it.each([
    ["读", { kind: "canvas.read", id: "a" } as const, () => store.readCanvas],
    ["改名", { kind: "canvas.patch", id: "a", patch: { title: "新" } } as const, () => store.patchCanvas],
    ["新建", { kind: "canvas.create", title: "新", subject: null } as const, () => store.createCanvas],
    ["删除", { kind: "canvas.trash", id: "a" } as const, () => store.trashCanvas],
    ["恢复", { kind: "canvas.restore", id: "a" } as const, () => store.restoreCanvas],
  ])("%s 出错也走同一套提示", async (_name, request, fn) => {
    const original = errno("EACCES");
    fn().mockImplementation(() => {
      throw original;
    });
    const result = await handleDataRequest(request);
    expect(result).toEqual({
      ok: false,
      code: "invalid-request",
      error: "画布文件写不进去，看看这个文件夹是不是只读",
    });
    expect(log).toHaveBeenCalledWith("[main] 画布操作失败:", original.message, original);
  });
});
