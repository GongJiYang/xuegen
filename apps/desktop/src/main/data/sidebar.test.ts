// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleDataRequest } from "./handler.js";
import { writeScope, writesVault } from "./vault-notify.js";
import { parseSidebarLayout, seedLayout, serializeSidebarLayout, type SidebarLayout } from "../../shared/sidebar-layout.js";

let dir: string | null = null;
let home: string;
let vault: string;
const originalHome = process.env.XUEGEN_HOME;
const originalToday = process.env.XUEGEN_TODAY;

function sidebarFile(): string {
  return join(vault, "wiki", "canvases", "sidebar.json");
}

function layout(loose: string[], rest?: Record<string, unknown>): SidebarLayout {
  return { version: 1, pins: [], areas: [], loose, ...(rest === undefined ? {} : { rest }) };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "xuegen-sidebar-channel-"));
  home = join(dir, "home");
  vault = join(dir, "vault");
  mkdirSync(join(home, "trash", "canvases"), { recursive: true });
  mkdirSync(join(vault, "wiki", "canvases"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  process.env.XUEGEN_HOME = home;
  process.env.XUEGEN_TODAY = "2027-01-01";
});

afterEach(() => {
  process.env.XUEGEN_HOME = originalHome;
  if (originalToday === undefined) delete process.env.XUEGEN_TODAY;
  else process.env.XUEGEN_TODAY = originalToday;
  if (dir !== null) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("sidebar.* 数据通道", () => {
  it("文件没有时读是空的；seed 写一次，第二个窗口再 seed 不覆盖", async () => {
    const missing = await handleDataRequest({ kind: "sidebar.read" });
    expect(missing).toEqual({ ok: true, data: { layout: null, bad: false } });

    const first = await handleDataRequest({
      kind: "sidebar.update",
      op: "seed",
      layout: seedLayout([{ key: "canvas:a" }, { key: "subject:math" }]),
    });
    expect(first).toEqual({
      ok: true,
      data: { layout: layout(["canvas:a", "subject:math"]), bad: false },
    });
    expect(existsSync(sidebarFile())).toBe(true);

    const second = await handleDataRequest({
      kind: "sidebar.update",
      op: "seed",
      layout: seedLayout([{ key: "canvas:b" }, { key: "canvas:a" }]),
    });
    expect(second).toEqual({
      ok: true,
      data: { layout: layout(["canvas:a", "subject:math"]), bad: false },
    });
    expect(readFileSync(sidebarFile(), "utf8")).toBe(
      `${JSON.stringify(layout(["canvas:a", "subject:math"]), null, 2)}\n`,
    );
  });

  it("两个窗口同时各加一项，两项都在；不认识的字段和不存在的键留着", async () => {
    writeFileSync(
      sidebarFile(),
      serializeSidebarLayout(layout(["canvas:old", "canvas:gone"], { future: { pin: true } })),
      "utf8",
    );
    const windowA = layout(["canvas:a", "canvas:old", "canvas:gone"], { future: { pin: true } });
    const windowB = layout(["canvas:b", "canvas:old", "canvas:gone"], { future: { pin: true } });
    const first = await handleDataRequest({ kind: "sidebar.update", op: "insert", layout: windowA });
    const second = await handleDataRequest({ kind: "sidebar.update", op: "insert", layout: windowB });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    const stored = parseSidebarLayout(readFileSync(sidebarFile(), "utf8"));
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    expect(stored.layout.loose).toEqual(["canvas:b", "canvas:a", "canvas:old", "canvas:gone"]);
    expect(stored.layout.rest).toEqual({ future: { pin: true } });
  });

  it("insert 可以删掉已经归了科目的旧 course: 键", async () => {
    writeFileSync(
      sidebarFile(),
      serializeSidebarLayout(layout(["course:calc", "canvas:a", "course:eng"])),
      "utf8",
    );
    const updated = await handleDataRequest({
      kind: "sidebar.update",
      op: "insert",
      layout: layout(["canvas:new", "canvas:a", "course:eng"]),
      remove: ["course:calc"],
    });
    expect(updated.ok).toBe(true);
    const stored = parseSidebarLayout(readFileSync(sidebarFile(), "utf8"));
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    expect(stored.layout.loose).toEqual(["canvas:new", "canvas:a", "course:eng"]);
  });

  it("文件坏了：读说坏了，写时先改名成 sidebar.bad-*.json 留着再写新的，返回 bad", async () => {
    const badText = "{ not json";
    writeFileSync(sidebarFile(), badText, "utf8");
    const read = await handleDataRequest({ kind: "sidebar.read" });
    expect(read).toEqual({ ok: true, data: { layout: null, bad: true } });

    const updated = await handleDataRequest({
      kind: "sidebar.update",
      op: "seed",
      layout: seedLayout([{ key: "canvas:a" }]),
    });
    expect(updated).toEqual({
      ok: true,
      data: { layout: layout(["canvas:a"]), bad: true },
    });
    const names = readdirSync(join(vault, "wiki", "canvases"));
    const backup = names.filter((name) => name.startsWith("sidebar.bad-") && name.endsWith(".json"));
    expect(backup).toHaveLength(1);
    expect(readFileSync(join(vault, "wiki", "canvases", backup[0]!), "utf8")).toBe(badText);
    expect(parseSidebarLayout(readFileSync(sidebarFile(), "utf8"))).toEqual({
      ok: true,
      layout: layout(["canvas:a"]),
    });
  });

  it("画布文件全程没被动过；sidebar.update 算库变化", async () => {
    const canvasFile = join(vault, "wiki", "canvases", "2026-12-22-01.canvas");
    const canvasText = '{"nodes":[],"edges":[]}\n';
    writeFileSync(canvasFile, canvasText, "utf8");
    const before = statSync(canvasFile).mtimeMs;
    await handleDataRequest({ kind: "sidebar.read" });
    await handleDataRequest({
      kind: "sidebar.update",
      op: "seed",
      layout: seedLayout([{ key: "canvas:2026-12-22-01" }]),
    });
    await handleDataRequest({
      kind: "sidebar.update",
      op: "insert",
      layout: layout(["canvas:new", "canvas:2026-12-22-01"]),
    });
    expect(readFileSync(canvasFile, "utf8")).toBe(canvasText);
    expect(statSync(canvasFile).mtimeMs).toBe(before);
    expect(writesVault("sidebar.update")).toBe(true);
    expect(writesVault("sidebar.read")).toBe(false);
    expect(writeScope("sidebar.update")).toBe("canvas");
  });

  it("侧栏顺序文件是符号链接时拒绝；库没配置报 vault-missing", async () => {
    const outside = join(dir as string, "outside.json");
    writeFileSync(outside, "{}", "utf8");
    symlinkSync(outside, sidebarFile());
    const read = await handleDataRequest({ kind: "sidebar.read" });
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.error).toContain("符号链接");
    const update = await handleDataRequest({
      kind: "sidebar.update",
      op: "seed",
      layout: seedLayout([{ key: "canvas:a" }]),
    });
    expect(update.ok).toBe(false);
    expect(readFileSync(outside, "utf8")).toBe("{}");

    process.env.XUEGEN_HOME = join(dir as string, "missing-home");
    mkdirSync(process.env.XUEGEN_HOME, { recursive: true });
    const missing = await handleDataRequest({ kind: "sidebar.read" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.code).toBe("vault-missing");
  });
});
