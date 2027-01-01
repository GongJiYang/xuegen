// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleDataRequest } from "./handler.js";
import {
  isSubjectTrashed,
  parseSidebarLayout,
  seedLayout,
  serializeSidebarLayout,
  type SidebarLayout,
} from "../../shared/sidebar-layout.js";

let dir: string | null = null;
let home: string;
let vault: string;
const originalHome = process.env.XUEGEN_HOME;

function sidebarFile(): string {
  return join(vault, "wiki", "canvases", "sidebar.json");
}

function initialLayout(): SidebarLayout {
  return {
    version: 1,
    pins: ["subject:math"],
    areas: [
      { id: "a", name: "甲", items: ["canvas:top", "subject:math", "canvas:bottom"] },
      { id: "b", name: "乙", items: ["subject:other"] },
    ],
    loose: ["subject:loose", "canvas:loose"],
  };
}

function readLayout(): SidebarLayout {
  const parsed = parseSidebarLayout(readFileSync(sidebarFile(), "utf8"));
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.layout;
}

function put(rel: string, text: string): void {
  const file = join(vault, rel);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "xuegen-sidebar-trash-"));
  home = join(dir, "home");
  vault = join(dir, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(vault, "wiki", "canvases"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  process.env.XUEGEN_HOME = home;
  put("wiki/canvases/sidebar.json", serializeSidebarLayout(initialLayout()));
  put("wiki/canvases/2026-12-01-01.canvas", '{"nodes":[],"edges":[],"xuegen":{"version":1,"title":"数学","subject":"math","home":true,"created":"c","updated":"u"}}\n');
  put("wiki/subjects/math.md", "---\nroute: 路线外\nrelated: []\n---\n\n# 数学\n");
  put("wiki/subjects/other.md", "---\nroute: 路线外\nrelated: []\n---\n\n# 别的\n");
});

afterEach(() => {
  process.env.XUEGEN_HOME = originalHome;
  if (dir !== null) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("sidebar.update 的科目回收站", () => {
  it("移走再恢复回原位，返回 previous 能撤销；库里除了 sidebar.json 没有文件变", async () => {
    const beforeBytes = new Map<string, Buffer>();
    const beforeMtimes = new Map<string, number>();
    for (const rel of ["wiki/canvases/2026-12-01-01.canvas", "wiki/subjects/math.md", "wiki/subjects/other.md"]) {
      beforeBytes.set(rel, readFileSync(join(vault, rel)));
      beforeMtimes.set(rel, statSync(join(vault, rel)).mtimeMs);
    }
    const trashed = await handleDataRequest({ kind: "sidebar.update", op: "trashItem", key: "subject:math", at: "2027-01-01T00:00:00.000Z" });
    expect(trashed.ok).toBe(true);
    if (!trashed.ok) return;
    const data = trashed.data as { layout: SidebarLayout; previous: SidebarLayout; bad: boolean };
    expect(data.previous).toEqual(initialLayout());
    expect(isSubjectTrashed(data.layout, "math")).toBe(true);
    expect(data.layout.areas[0]?.items).toEqual(["canvas:top", "subject:math", "canvas:bottom"]);
    expect(data.layout.pins).toEqual(["subject:math"]);
    const stored = readLayout();
    expect(stored).toEqual(data.layout);
    expect(stored.trashed).toEqual([{ key: "subject:math", at: "2027-01-01T00:00:00.000Z" }]);
    for (const rel of beforeBytes.keys()) {
      expect(readFileSync(join(vault, rel)).equals(beforeBytes.get(rel)!)).toBe(true);
      expect(statSync(join(vault, rel)).mtimeMs).toBe(beforeMtimes.get(rel));
    }
    const restored = await handleDataRequest({ kind: "sidebar.update", op: "restoreItem", key: "subject:math" });
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    const after = restored.data as { layout: SidebarLayout; previous: SidebarLayout };
    expect(after.layout).toEqual(initialLayout());
    expect(after.previous).toEqual(stored);
    expect(readLayout()).toEqual(initialLayout());
    const undo = await handleDataRequest({
      kind: "sidebar.update",
      op: "replace",
      expect: after.layout,
      next: after.previous,
    });
    expect(undo.ok).toBe(true);
    expect(readLayout()).toEqual(stored);
  });

  it("移走后重开、数据重读很多次、insert 带新项都不会自己回来，也不会重复插入", async () => {
    await handleDataRequest({ kind: "sidebar.update", op: "trashItem", key: "subject:other", at: "t" });
    for (let count = 0; count < 5; count += 1) {
      const read = await handleDataRequest({ kind: "sidebar.read" });
      expect(read.ok).toBe(true);
      if (read.ok) {
        const layout = (read.data as { layout: SidebarLayout | null }).layout;
        expect(layout?.trashed).toEqual([{ key: "subject:other", at: "t" }]);
        expect(layout?.areas[1]?.items).toEqual(["subject:other"]);
      }
    }
    const entries = seedLayout([
      { key: "subject:math" },
      { key: "subject:other" },
      { key: "canvas:new" },
      { key: "subject:brand-new" },
    ]);
    const inserted = await handleDataRequest({ kind: "sidebar.update", op: "insert", layout: entries });
    expect(inserted.ok).toBe(true);
    const layout = readLayout();
    expect(layout.loose.filter((key) => key === "subject:other")).toHaveLength(0);
    expect(layout.loose).toContain("canvas:new");
    expect(layout.loose).toContain("subject:brand-new");
    expect(isSubjectTrashed(layout, "other")).toBe(true);
    const again = await handleDataRequest({
      kind: "sidebar.update",
      op: "insert",
      layout: seedLayout([{ key: "subject:other" }, { key: "canvas:new" }]),
    });
    expect(again.ok).toBe(true);
    const after = readLayout();
    expect(after).toEqual(layout);
    const seeded = await handleDataRequest({
      kind: "sidebar.update",
      op: "seed",
      layout: seedLayout([{ key: "subject:other" }, { key: "canvas:other-window" }]),
    });
    expect(seeded.ok).toBe(true);
    expect(readLayout()).toEqual(layout);
  });

  it("两个窗口同时改：移走一科和加领域/挪项互不覆盖", async () => {
    const [trashed, created] = await Promise.all([
      handleDataRequest({ kind: "sidebar.update", op: "trashItem", key: "subject:math", at: "t1" }),
      handleDataRequest({ kind: "sidebar.update", op: "createArea", id: "new", name: "新领域" }),
    ]);
    expect(trashed.ok).toBe(true);
    expect(created.ok).toBe(true);
    const [moved, restored] = await Promise.all([
      handleDataRequest({ kind: "sidebar.update", op: "moveItem", key: "canvas:bottom", area: "new", before: null }),
      handleDataRequest({ kind: "sidebar.update", op: "restoreItem", key: "subject:math" }),
    ]);
    expect(moved.ok).toBe(true);
    expect(restored.ok).toBe(true);
    const layout = readLayout();
    expect(layout.areas.map((area) => [area.id, area.items])).toEqual([
      ["a", ["canvas:top", "subject:math"]],
      ["b", ["subject:other"]],
      ["new", ["canvas:bottom"]],
    ]);
    expect(layout.pins).toEqual(["subject:math"]);
    expect(layout.trashed).toBeUndefined();
  });

  it("只收 subject: 键；非 subject 拒绝且文件不动", async () => {
    const before = readFileSync(sidebarFile());
    const rejected = await handleDataRequest({ kind: "sidebar.update", op: "trashItem", key: "canvas:top" } as never);
    expect(rejected.ok).toBe(false);
    expect(readFileSync(sidebarFile()).equals(before)).toBe(true);
  });

  it("sidebar.json 坏了：读到 null/bad，科目重新出现；写时留着坏文件，其他内容不丢", async () => {
    const badText = "{ broken";
    writeFileSync(sidebarFile(), badText, "utf8");
    const read = await handleDataRequest({ kind: "sidebar.read" });
    expect(read).toEqual({ ok: true, data: { layout: null, bad: true } });
    const recovered = await handleDataRequest({
      kind: "sidebar.update",
      op: "seed",
      layout: seedLayout([{ key: "subject:math" }, { key: "subject:other" }, { key: "canvas:a" }]),
    });
    expect(recovered.ok).toBe(true);
    if (recovered.ok) expect((recovered.data as { bad: boolean }).bad).toBe(true);
    expect(readLayout().loose).toEqual(["subject:math", "subject:other", "canvas:a"]);
    const backups = readdirSync(join(vault, "wiki", "canvases")).filter((name) => name.startsWith("sidebar.bad-"));
    expect(backups).toHaveLength(1);
    expect(readFileSync(join(vault, "wiki", "canvases", backups[0]!), "utf8")).toBe(badText);
    expect(existsSync(join(vault, "wiki", "subjects", "math.md"))).toBe(true);
  });

  it("老文件没有 trashed 也能读，改别的操作时不凭空加字段", async () => {
    const old = { version: 1, pins: [], areas: [], loose: ["canvas:a"] };
    writeFileSync(sidebarFile(), `${JSON.stringify(old, null, 2)}\n`, "utf8");
    const read = await handleDataRequest({ kind: "sidebar.read" });
    expect(read.ok).toBe(true);
    if (read.ok) expect((read.data as { layout: SidebarLayout }).layout).toEqual(old);
    const renamed = await handleDataRequest({ kind: "sidebar.update", op: "dismissHint" });
    expect(renamed.ok).toBe(true);
    const text = readFileSync(sidebarFile(), "utf8");
    expect(text).not.toContain("trashed");
  });
});
