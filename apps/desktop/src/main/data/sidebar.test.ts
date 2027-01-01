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
      data: { layout: layout(["canvas:a", "subject:math"]), previous: null, bad: false },
    });
    expect(existsSync(sidebarFile())).toBe(true);

    const second = await handleDataRequest({
      kind: "sidebar.update",
      op: "seed",
      layout: seedLayout([{ key: "canvas:b" }, { key: "canvas:a" }]),
    });
    expect(second).toEqual({
      ok: true,
      data: { layout: layout(["canvas:a", "subject:math"]), previous: layout(["canvas:a", "subject:math"]), bad: false },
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
      data: { layout: layout(["canvas:a"]), previous: null, bad: true },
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

describe("sidebar.update 的领域、置顶和撤回操作", () => {
  async function storedLayout(): Promise<SidebarLayout> {
    const parsed = parseSidebarLayout(readFileSync(sidebarFile(), "utf8"));
    if (!parsed.ok) throw new Error(parsed.reason);
    return parsed.layout;
  }

  it("每种操作都在锁里重读最新文件再算再写", async () => {
    await handleDataRequest({ kind: "sidebar.update", op: "seed", layout: layout(["canvas:a", "canvas:b", "canvas:c"]) });
    const requests = [
      { kind: "sidebar.update", op: "createArea", id: "math", name: "数学" },
      { kind: "sidebar.update", op: "renameArea", id: "math", name: " 离散数学 " },
      { kind: "sidebar.update", op: "moveItem", key: "canvas:a", area: "math", before: null },
      { kind: "sidebar.update", op: "moveItem", key: "canvas:b", area: "math", before: "canvas:a" },
      { kind: "sidebar.update", op: "pinItem", key: "canvas:a", before: null },
      { kind: "sidebar.update", op: "unpinItem", key: "canvas:a" },
      { kind: "sidebar.update", op: "pinItem", key: "canvas:a", before: null },
      { kind: "sidebar.update", op: "createArea", id: "other", name: "别的" },
      { kind: "sidebar.update", op: "moveArea", id: "other", before: "math" },
      { kind: "sidebar.update", op: "applySuggestion", areas: [{ id: "more", name: "更多", items: ["canvas:c"] }] },
      { kind: "sidebar.update", op: "dismissHint" },
      { kind: "sidebar.update", op: "importFolders", folders: [{ id: "old", name: "旧", files: ["/tmp/a.jsonl"] }] },
    ] as const;
    for (const request of requests) {
      const response = await handleDataRequest(request as never);
      expect(response.ok, JSON.stringify(request)).toBe(true);
    }
    const stored = await storedLayout();
    expect(stored.hint).toBe("done");
    expect(stored.pins).toEqual(["canvas:a"]);
    expect(stored.areas.map((area) => [area.id, area.name, area.items])).toEqual([
      ["other", "别的", []],
      ["math", "离散数学", ["canvas:b", "canvas:a"]],
      ["more", "更多", ["canvas:c"]],
      ["old", "旧", ["chat:a.jsonl"]],
    ]);
    expect(stored.loose).toEqual([]);
    const deleted = await handleDataRequest({ kind: "sidebar.update", op: "deleteArea", id: "math" });
    expect(deleted.ok).toBe(true);
    const afterDelete = await storedLayout();
    expect(afterDelete.areas.some((area) => area.id === "math")).toBe(false);
    expect(afterDelete.loose).toEqual(["canvas:b", "canvas:a"]);
  });

  it("两个窗口交错操作：后写的不盖掉先写的", async () => {
    await handleDataRequest({ kind: "sidebar.update", op: "seed", layout: layout(["canvas:x", "canvas:y"]) });
    await handleDataRequest({ kind: "sidebar.update", op: "createArea", id: "a", name: "甲" });
    await handleDataRequest({ kind: "sidebar.update", op: "createArea", id: "b", name: "乙" });
    await handleDataRequest({ kind: "sidebar.update", op: "moveItem", key: "canvas:x", area: "a", before: null });
    await handleDataRequest({ kind: "sidebar.update", op: "pinItem", key: "canvas:y", before: null });
    const stored = await storedLayout();
    expect(stored.areas).toEqual([
      { id: "a", name: "甲", items: ["canvas:x"] },
      { id: "b", name: "乙", items: [] },
    ]);
    expect(stored.pins).toEqual(["canvas:y"]);
    expect(stored.loose).toEqual(["canvas:y"]);
  });

  it("replace：expect 一样才写成 next；别人改过以后不写并返回冲突原因；能撤销", async () => {
    const initial = layout(["canvas:a"]);
    await handleDataRequest({ kind: "sidebar.update", op: "seed", layout: initial });
    const created = await handleDataRequest({ kind: "sidebar.update", op: "createArea", id: "a", name: "甲" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const afterCreate = (created.data as { layout: SidebarLayout }).layout;
    await handleDataRequest({ kind: "sidebar.update", op: "createArea", id: "b", name: "乙" });
    const beforeConflict = readFileSync(sidebarFile(), "utf8");
    const conflict = await handleDataRequest({
      kind: "sidebar.update",
      op: "replace",
      expect: afterCreate,
      next: initial,
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.error).toBe("侧栏又有新改动，没撤回");
    expect(readFileSync(sidebarFile(), "utf8")).toBe(beforeConflict);
    const current = await storedLayout();
    const undone = await handleDataRequest({
      kind: "sidebar.update",
      op: "replace",
      expect: current,
      next: initial,
    });
    expect(undone.ok).toBe(true);
    expect(await storedLayout()).toEqual(initial);
  });

  it("sidebar.update 返回锁里读到的 previous（改之前的样子）", async () => {
    const initial = layout(["canvas:a"]);
    await handleDataRequest({ kind: "sidebar.update", op: "seed", layout: initial });
    const created = await handleDataRequest({ kind: "sidebar.update", op: "createArea", id: "a", name: "甲" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect((created.data as { previous: SidebarLayout | null }).previous).toEqual(initial);
  });

  it("文件坏了、不存在时和 insert 一样处理", async () => {
    const missing = await handleDataRequest({ kind: "sidebar.update", op: "createArea", id: "a", name: "甲" });
    expect(missing.ok).toBe(true);
    expect((await storedLayout()).areas).toEqual([{ id: "a", name: "甲", items: [] }]);

    const badText = "{ not json";
    writeFileSync(sidebarFile(), badText, "utf8");
    const badCreate = await handleDataRequest({ kind: "sidebar.update", op: "createArea", id: "b", name: "乙" });
    expect(badCreate).toEqual({
      ok: true,
      data: {
        layout: {
          version: 1,
          pins: [],
          areas: [{ id: "b", name: "乙", items: [] }],
          loose: [],
          hint: "done",
        },
        previous: null,
        bad: true,
      },
    });
    const names = readdirSync(join(vault, "wiki", "canvases"));
    expect(names.filter((name) => name.startsWith("sidebar.bad-") && name.endsWith(".json"))).toHaveLength(1);

    writeFileSync(sidebarFile(), badText, "utf8");
    const replaced = await handleDataRequest({
      kind: "sidebar.update",
      op: "replace",
      expect: initialLayout(),
      next: initialLayout(),
    });
    expect(replaced.ok).toBe(true);
    if (replaced.ok) expect((replaced.data as { bad: boolean }).bad).toBe(true);
    expect(await storedLayout()).toEqual(initialLayout());
  });

});

function initialLayout(): SidebarLayout {
  return { version: 1, pins: [], areas: [], loose: [] };
}
