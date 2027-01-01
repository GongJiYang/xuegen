import { describe, expect, it } from "vitest";
import {
  applyLayout,
  applySidebarLayoutOp,
  applySuggestion,
  createArea,
  deleteArea,
  dismissHint,
  groupSidebar,
  importFolders,
  insertNew,
  isSidebarRequest,
  layoutItemKeys,
  moveArea,
  moveItem,
  normalizeSidebarLayout,
  parseSidebarLayout,
  pinItem,
  renameArea,
  sameSidebarLayout,
  seedLayout,
  serializeSidebarLayout,
  suggestAreas,
  unpinItem,
  type SidebarLayout,
} from "./sidebar-layout.js";

function layoutOf(over: Partial<SidebarLayout> = {}): SidebarLayout {
  return { version: 1, pins: [], areas: [], loose: [], ...over };
}

function item(key: string, subjectId: string | null = null): { key: string; subjectId: string | null } {
  return { key, subjectId };
}

describe("parseSidebarLayout / serializeSidebarLayout", () => {
  it("坏 JSON、空文件、不是对象、版本不认识、形状不对都返回原因不抛", () => {
    for (const text of [
      "",
      "{",
      "[]",
      "{}",
      JSON.stringify({ version: 2, pins: [], areas: [], loose: [] }),
      JSON.stringify({ version: 1, pins: "x", areas: [], loose: [] }),
      JSON.stringify({ version: 1, pins: [], areas: [{ id: "a", name: "A", items: [1] }], loose: [] }),
    ]) {
      const parsed = parseSidebarLayout(text);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.reason.length).toBeGreaterThan(0);
    }
  });

  it("重复键留第一处，不认识的顶层字段留着写回", () => {
    const parsed = parseSidebarLayout(
      JSON.stringify({
        version: 1,
        pins: ["canvas:a", "subject:x"],
        areas: [{ id: "math", name: "数学", items: ["subject:x", "course:c", "canvas:a"] }],
        loose: ["course:c", "canvas:b"],
        extraTop: { keep: true },
        another: [1, 2],
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.layout.pins).toEqual(["canvas:a", "subject:x"]);
    expect(parsed.layout.areas[0]?.items).toEqual(["subject:x", "course:c", "canvas:a"]);
    expect(parsed.layout.loose).toEqual(["canvas:b"]);
    expect(parsed.layout.rest).toEqual({ extraTop: { keep: true }, another: [1, 2] });
    const text = serializeSidebarLayout(parsed.layout);
    const again = parseSidebarLayout(text);
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.layout).toEqual(parsed.layout);
      const raw = JSON.parse(text) as Record<string, unknown>;
      expect(raw.extraTop).toEqual({ keep: true });
      expect(raw.another).toEqual([1, 2]);
    }
  });

  it("不认识的区域字段也留着写回", () => {
    const parsed = parseSidebarLayout(
      JSON.stringify({
        version: 1,
        pins: [],
        areas: [{ id: "math", name: "数学", items: ["canvas:a"], collapsed: true }],
        loose: [],
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(JSON.parse(serializeSidebarLayout(parsed.layout)).areas[0].collapsed).toBe(true);
  });
});

describe("applyLayout", () => {
  it("按文件里的顺序排；文件里有现在没有的留着，恢复后还在原位；现在有文件里没有的放最前面", () => {
    const layout = layoutOf({ loose: ["canvas:a", "canvas:gone", "canvas:b"] });
    const entries = [item("canvas:b"), item("canvas:new"), item("canvas:a")];
    expect(applyLayout(entries, layout).map((entry) => entry.key)).toEqual([
      "canvas:new",
      "canvas:a",
      "canvas:b",
    ]);
    expect(layout.loose).toEqual(["canvas:a", "canvas:gone", "canvas:b"]);
    const restored = [item("canvas:new"), item("canvas:a"), item("canvas:gone"), item("canvas:b")];
    expect(applyLayout(restored, layout).map((entry) => entry.key)).toEqual([
      "canvas:new",
      "canvas:a",
      "canvas:gone",
      "canvas:b",
    ]);
  });

  it("科目没了画布还在：画布用原来科目的位置；科目还在时不多占位置", () => {
    const layout = layoutOf({ loose: ["canvas:top", "subject:math", "canvas:bottom"] });
    expect(
      applyLayout([item("canvas:bottom"), item("canvas:math-home", "math"), item("canvas:top")], layout)
        .map((entry) => entry.key),
    ).toEqual(["canvas:top", "canvas:math-home", "canvas:bottom"]);
    expect(
      applyLayout(
        [item("canvas:bottom"), item("subject:math", "math"), item("canvas:math-extra", "math"), item("canvas:top")],
        layout,
      ).map((entry) => entry.key),
    ).toEqual(["canvas:math-extra", "canvas:top", "subject:math", "canvas:bottom"]);
  });

  it("读进来的布局有重复键、不认识的字段、不存在的键：列表一项不丢", () => {
    const parsed = parseSidebarLayout(
      JSON.stringify({
        version: 1,
        pins: ["canvas:a"],
        areas: [{ id: "x", name: "X", items: ["canvas:a", "canvas:b"] }],
        loose: ["canvas:c", "canvas:gone"],
        extra: 1,
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const entries = ["canvas:c", "canvas:a", "canvas:b", "canvas:new"].map((key) => item(key));
    const out = applyLayout(entries, parsed.layout);
    expect(out.map((entry) => entry.key)).toEqual(["canvas:new", "canvas:a", "canvas:b", "canvas:c"]);
    expect(out).toHaveLength(entries.length);
    expect(new Set(out.map((entry) => entry.key)).size).toBe(out.length);
    expect(parsed.layout.rest).toEqual({ extra: 1 });
  });

  it("随便生成的项和布局：出来的项和进去的一样多、不重复", () => {
    let seed = 7;
    const next = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed;
    };
    for (let round = 0; round < 80; round += 1) {
      const count = 1 + (next() % 12);
      const keys: string[] = [];
      for (let index = 0; index < count; index += 1) keys.push(`canvas:k${round}-${index}`);
      const layoutKeys = keys.filter(() => next() % 3 !== 0);
      layoutKeys.sort(() => (next() % 2 === 0 ? -1 : 1));
      const layout = layoutOf({
        pins: layoutKeys.slice(0, 2),
        loose: [...layoutKeys.slice(2), "canvas:missing"],
      });
      const entries = keys.map((key) => item(key));
      const out = applyLayout(entries, layout);
      expect(out).toHaveLength(entries.length);
      expect(new Set(out.map((entry) => entry.key)).size).toBe(out.length);
      expect(out.map((entry) => entry.key).sort()).toEqual(keys.slice().sort());
    }
  });
});

describe("seedLayout / insertNew", () => {
  it("seed 按看到的顺序、去重，不写别处", () => {
    const seeded = seedLayout([item("subject:a"), item("canvas:b"), item("subject:a"), item("course:c")]);
    expect(seeded).toEqual({
      version: 1,
      pins: [],
      areas: [],
      loose: ["subject:a", "canvas:b", "course:c"],
    });
  });

  it("新建的放最前，文件里暂时没有的留着，科目画布继承位置时不重复加", () => {
    const layout = layoutOf({
      loose: ["canvas:a", "canvas:gone", "subject:math"],
      rest: { future: { x: 1 } },
    });
    const next = insertNew(layout, [
      item("canvas:new"),
      item("canvas:a"),
      item("canvas:math-home", "math"),
    ]);
    expect(next.loose).toEqual(["canvas:new", "canvas:a", "canvas:gone", "subject:math"]);
    expect(next.rest).toEqual({ future: { x: 1 } });
    const subjectLayout = layoutOf({ loose: ["canvas:a", "subject:math", "canvas:b"] });
    expect(insertNew(subjectLayout, [item("canvas:math-home", "math"), item("canvas:a")])).toBe(subjectLayout);
    expect(insertNew(layout, [item("canvas:a"), item("canvas:gone")])).toBe(layout);
  });
});

describe("归了科目的课不写进布局", () => {
  it("seed 和 insert 都跳过已经归了科目的 course: 键；insert 返回要删掉的旧键", () => {
    const seeded = seedLayout(
      [item("subject:math"), item("course:calc"), item("course:eng"), item("canvas:a")],
      ["calc"],
    );
    expect(seeded.loose).toEqual(["subject:math", "course:eng", "canvas:a"]);
    const layout = layoutOf({ loose: ["course:calc", "canvas:a", "course:eng"] });
    const next = insertNew(layout, [item("canvas:new"), item("course:calc"), item("course:eng")], ["calc"]);
    expect(next.loose).toEqual(["canvas:new", "canvas:a", "course:eng"]);
    expect(next).not.toBe(layout);
    expect(insertNew(layout, [item("canvas:a"), item("course:eng")], [])).toBe(layout);
  });
});

describe("isSidebarRequest", () => {
  it("只认 read 和 seed/insert 两种 update，形状不对拒绝", () => {
    expect(isSidebarRequest({ kind: "sidebar.read" })).toBe(true);
    expect(isSidebarRequest({ kind: "sidebar.read", extra: 1 })).toBe(false);
    const layout = seedLayout([item("canvas:a")]);
    expect(isSidebarRequest({ kind: "sidebar.update", op: "seed", layout })).toBe(true);
    expect(isSidebarRequest({ kind: "sidebar.update", op: "insert", layout })).toBe(true);
    expect(isSidebarRequest({ kind: "sidebar.update", op: "delete", layout })).toBe(false);
    expect(isSidebarRequest({ kind: "sidebar.update", op: "seed", layout: { version: 2 } })).toBe(false);
    expect(isSidebarRequest({ kind: "sidebar.update", op: "seed", layout, extra: true })).toBe(false);
    expect(isSidebarRequest({ kind: "sidebar.update", op: "insert", layout, remove: ["course:calc"] })).toBe(true);
    expect(isSidebarRequest({ kind: "sidebar.update", op: "insert", layout, remove: [1] })).toBe(false);
    expect(layoutItemKeys(layout)).toEqual(["canvas:a"]);
  });

  it("每种新操作逐种校验，多余字段和缺字段拒绝", () => {
    const layout = layoutOf({ loose: ["canvas:a"] });
    const valid = [
      { kind: "sidebar.update", op: "createArea", id: "a", name: "数学" },
      { kind: "sidebar.update", op: "renameArea", id: "a", name: "数学" },
      { kind: "sidebar.update", op: "deleteArea", id: "a" },
      { kind: "sidebar.update", op: "moveArea", id: "a", before: null },
      { kind: "sidebar.update", op: "moveItem", key: "canvas:a", area: null, before: null },
      { kind: "sidebar.update", op: "pinItem", key: "canvas:a", before: null },
      { kind: "sidebar.update", op: "unpinItem", key: "canvas:a" },
      { kind: "sidebar.update", op: "applySuggestion", areas: [{ id: "a", name: "数学", items: ["canvas:a"] }] },
      { kind: "sidebar.update", op: "dismissHint" },
      { kind: "sidebar.update", op: "importFolders", folders: [{ id: "f", name: "旧", files: ["/tmp/a.jsonl"] }] },
      { kind: "sidebar.update", op: "replace", expect: layout, next: layout },
    ];
    for (const request of valid) {
      expect(isSidebarRequest(request), JSON.stringify(request)).toBe(true);
    }
    const invalid: unknown[] = [
      { kind: "sidebar.update", op: "createArea", id: "", name: "数学" },
      { kind: "sidebar.update", op: "createArea", id: "a", name: "数学", extra: 1 },
      { kind: "sidebar.update", op: "renameArea", id: "a" },
      { kind: "sidebar.update", op: "deleteArea", id: "a", extra: 1 },
      { kind: "sidebar.update", op: "moveArea", id: "a" },
      { kind: "sidebar.update", op: "moveArea", id: "a", before: 1 },
      { kind: "sidebar.update", op: "moveItem", key: "canvas:a", area: null },
      { kind: "sidebar.update", op: "moveItem", key: "canvas:a", area: null, before: null, extra: 1 },
      { kind: "sidebar.update", op: "pinItem", key: "canvas:a" },
      { kind: "sidebar.update", op: "pinItem", key: "canvas:a", before: null, extra: 1 },
      { kind: "sidebar.update", op: "unpinItem", key: "canvas:a", extra: 1 },
      { kind: "sidebar.update", op: "applySuggestion", areas: [{ id: "a", name: "数学", items: ["x"], extra: 1 }] },
      { kind: "sidebar.update", op: "applySuggestion", areas: "x" },
      { kind: "sidebar.update", op: "dismissHint", extra: 1 },
      { kind: "sidebar.update", op: "importFolders", folders: [{ id: "f", name: "旧", files: [1] }] },
      { kind: "sidebar.update", op: "importFolders", folders: [{ id: "f", name: "旧", files: [], extra: 1 }] },
      { kind: "sidebar.update", op: "replace", expect: layout },
      { kind: "sidebar.update", op: "replace", expect: layout, next: layout, extra: 1 },
      { kind: "sidebar.update", op: "seed", layout, remove: [] },
      { kind: "sidebar.update", op: "insert", layout, extra: 1 },
    ];
    for (const request of invalid) {
      expect(isSidebarRequest(request), JSON.stringify(request)).toBe(false);
    }
  });
});

describe("布局的 pins、hint 和规范化", () => {
  it("项在领域和 loose 里只留第一处，pins 另外算；pins 里别处没有的补到 loose 最前", () => {
    const layout = normalizeSidebarLayout(
      layoutOf({
        pins: ["canvas:pin", "canvas:a", "canvas:pin"],
        areas: [{ id: "a", name: "甲", items: ["canvas:a", "canvas:b", "canvas:a"] }],
        loose: ["canvas:b", "canvas:c", "canvas:c"],
      }),
    );
    expect(layout.pins).toEqual(["canvas:pin", "canvas:a"]);
    expect(layout.areas[0]?.items).toEqual(["canvas:a", "canvas:b"]);
    expect(layout.loose).toEqual(["canvas:pin", "canvas:c"]);
  });

  it("hint 只认 done，读写保留，坏值解析失败", () => {
    const parsed = parseSidebarLayout(
      JSON.stringify({ version: 1, pins: [], areas: [], loose: [], hint: "done", extra: 1 }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.layout.hint).toBe("done");
    expect(parsed.layout.rest).toEqual({ extra: 1 });
    const again = parseSidebarLayout(serializeSidebarLayout(parsed.layout));
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.layout).toEqual(parsed.layout);
    const bad = parseSidebarLayout(JSON.stringify({ version: 1, pins: [], areas: [], loose: [], hint: "no" }));
    expect(bad.ok).toBe(false);
    expect(normalizeSidebarLayout(parsed.layout)).toBe(parsed.layout);
  });
});

describe("领域和置顶的纯函数", () => {
  it("createArea 放最后，重复 id 不动，建过就记 hint done", () => {
    const layout = layoutOf({ rest: { future: 1 } });
    const one = createArea(layout, { id: "a", name: "数学" });
    expect(one.areas).toEqual([{ id: "a", name: "数学", items: [] }]);
    expect(one.hint).toBe("done");
    expect(one.rest).toEqual({ future: 1 });
    const two = createArea(one, { id: "b", name: "计算" });
    expect(two.areas.map((area) => area.id)).toEqual(["a", "b"]);
    expect(createArea(two, { id: "a", name: "别的" })).toBe(two);
  });

  it("renameArea 去首尾空白，空的不改，最长 40 字，找不到不动", () => {
    const parsed = parseSidebarLayout(
      JSON.stringify({
        version: 1,
        pins: [],
        areas: [{ id: "a", name: "数学", items: [], collapsed: true }],
        loose: [],
      }),
    );
    if (!parsed.ok) throw new Error(parsed.reason);
    const layout = parsed.layout;
    const renamed = renameArea(layout, { id: "a", name: "  离散数学  " });
    expect(renamed.areas[0]?.name).toBe("离散数学");
    expect(renamed.areas[0]).toMatchObject({ collapsed: true });
    expect(renameArea(layout, { id: "a", name: "   " })).toBe(layout);
    expect(renameArea(layout, { id: "missing", name: "别的" })).toBe(layout);
    expect(renameArea(layout, { id: "a", name: "数学" })).toBe(layout);
    const long = renameArea(layout, { id: "a", name: "字".repeat(50) });
    expect(Array.from(long.areas[0]?.name ?? "")).toHaveLength(40);
  });

  it("deleteArea 按原顺序放到 loose 最前，对话也留着，找不到不动", () => {
    const layout = layoutOf({
      pins: ["canvas:p", "chat:gone"],
      areas: [
        { id: "a", name: "甲", items: ["canvas:p", "chat:gone", "canvas:1", "canvas:2"] },
        { id: "b", name: "乙", items: ["canvas:3"] },
      ],
      loose: ["canvas:0"],
    });
    const next = deleteArea(layout, { id: "a" });
    expect(next.loose).toEqual(["canvas:p", "chat:gone", "canvas:1", "canvas:2", "canvas:0"]);
    expect(next.areas.map((area) => area.id)).toEqual(["b"]);
    expect(next.pins).toEqual(["canvas:p", "chat:gone"]);
    expect(deleteArea(layout, { id: "missing" })).toBe(layout);
  });

  it("moveArea 放在 before 前或最后，找不到 id 不动，找不到 before 放最后，重复不动", () => {
    const layout = layoutOf({
      areas: [
        { id: "a", name: "甲", items: [] },
        { id: "b", name: "乙", items: [] },
        { id: "c", name: "丙", items: [] },
      ],
    });
    expect(moveArea(layout, { id: "c", before: "a" }).areas.map((area) => area.id)).toEqual(["c", "a", "b"]);
    expect(moveArea(layout, { id: "a", before: null }).areas.map((area) => area.id)).toEqual(["b", "c", "a"]);
    expect(moveArea(layout, { id: "a", before: "missing" }).areas.map((area) => area.id)).toEqual(["b", "c", "a"]);
    expect(moveArea(layout, { id: "missing", before: "a" })).toBe(layout);
    expect(moveArea(layout, { id: "a", before: "a" })).toBe(layout);
    const moved = moveArea(layout, { id: "c", before: "a" });
    expect(moveArea(moved, { id: "c", before: "a" })).toBe(moved);
  });

  it("moveItem 换领域、放 loose、before 前或最后；找不到领域放 loose 最后；新 key 加进去；不丢不重", () => {
    const layout = layoutOf({
      pins: ["canvas:a"],
      areas: [{ id: "a", name: "甲", items: ["canvas:a", "canvas:b"] }],
      loose: ["canvas:c"],
    });
    const toLoose = moveItem(layout, { key: "canvas:a", area: null, before: "canvas:c" });
    expect(toLoose.loose).toEqual(["canvas:a", "canvas:c"]);
    expect(toLoose.areas[0]?.items).toEqual(["canvas:b"]);
    expect(toLoose.pins).toEqual(["canvas:a"]);
    const toEnd = moveItem(layout, { key: "canvas:a", area: "a", before: null });
    expect(toEnd.areas[0]?.items).toEqual(["canvas:b", "canvas:a"]);
    const toFront = moveItem(toEnd, { key: "canvas:a", area: "a", before: "canvas:b" });
    expect(toFront.areas[0]?.items).toEqual(["canvas:a", "canvas:b"]);
    const missingArea = moveItem(layout, { key: "canvas:a", area: "missing", before: null });
    expect(missingArea.loose).toEqual(["canvas:c", "canvas:a"]);
    expect(missingArea.areas[0]?.items).toEqual(["canvas:b"]);
    const missingBefore = moveItem(layout, { key: "canvas:a", area: "a", before: "missing" });
    expect(missingBefore.areas[0]?.items).toEqual(["canvas:b", "canvas:a"]);
    const added = moveItem(layout, { key: "canvas:new", area: "a", before: "canvas:b" });
    expect(added.areas[0]?.items).toEqual(["canvas:a", "canvas:new", "canvas:b"]);
    expect(moveItem(layout, { key: "canvas:a", area: "a", before: "canvas:b" })).toBe(layout);
    expect(moveItem(layout, { key: "canvas:a", area: "a", before: "canvas:a" })).toBe(layout);
  });

  it("置顶后项还在原来的领域里；挪别的项再取消置顶，还在原来的相对位置；所在领域删了取消后在 loose", () => {
    const layout = layoutOf({
      areas: [{ id: "a", name: "甲", items: ["canvas:a", "canvas:b", "canvas:c"] }],
    });
    const pinned = pinItem(layout, { key: "canvas:b", before: null });
    expect(pinned.pins).toEqual(["canvas:b"]);
    expect(pinned.areas[0]?.items).toEqual(["canvas:a", "canvas:b", "canvas:c"]);
    const movedOther = moveItem(pinned, { key: "canvas:c", area: "a", before: "canvas:a" });
    expect(movedOther.areas[0]?.items).toEqual(["canvas:c", "canvas:a", "canvas:b"]);
    const unpinned = unpinItem(movedOther, { key: "canvas:b" });
    expect(unpinned.pins).toEqual([]);
    expect(unpinned.areas[0]?.items).toEqual(["canvas:c", "canvas:a", "canvas:b"]);
    expect(unpinItem(unpinned, { key: "canvas:b" })).toBe(unpinned);
    const deleted = deleteArea(pinned, { id: "a" });
    expect(deleted.pins).toEqual(["canvas:b"]);
    expect(deleted.loose).toEqual(["canvas:a", "canvas:b", "canvas:c"]);
    const after = unpinItem(deleted, { key: "canvas:b" });
    expect(after.pins).toEqual([]);
    expect(after.loose).toContain("canvas:b");
  });

  it("pinItem 放 before 前，别处没有的项补到 loose 最前；unpin 不丢项", () => {
    const layout = layoutOf({ loose: ["canvas:a", "canvas:b"] });
    const first = pinItem(layout, { key: "canvas:a", before: null });
    expect(first.pins).toEqual(["canvas:a"]);
    const second = pinItem(first, { key: "canvas:b", before: "canvas:a" });
    expect(second.pins).toEqual(["canvas:b", "canvas:a"]);
    expect(pinItem(second, { key: "canvas:b", before: "canvas:a" })).toBe(second);
    const missing = pinItem(layout, { key: "canvas:new", before: null });
    expect(missing.loose).toEqual(["canvas:new", "canvas:a", "canvas:b"]);
    expect(missing.pins).toEqual(["canvas:new"]);
    expect(unpinItem(layout, { key: "canvas:a" })).toBe(layout);
    const onlyPin = unpinItem(layoutOf({ pins: ["canvas:a"] }), { key: "canvas:a" });
    expect(onlyPin.loose).toEqual(["canvas:a"]);
  });

  it("applySuggestion 把 loose 里的项分到新领域并记 done；dismissHint 只记 done；重复不动", () => {
    const layout = layoutOf({ loose: ["subject:a", "subject:b", "canvas:x"] });
    const areas = [
      { id: "m", name: "数学", items: ["subject:a", "subject:b"] },
      { id: "n", name: "空", items: [] },
    ];
    const applied = applySuggestion(layout, areas);
    expect(applied.areas).toEqual([{ id: "m", name: "数学", items: ["subject:a", "subject:b"] }]);
    expect(applied.loose).toEqual(["canvas:x"]);
    expect(applied.hint).toBe("done");
    expect(applySuggestion(applied, areas)).toBe(applied);
    const dismissed = dismissHint(layout);
    expect(dismissed.hint).toBe("done");
    expect(dismissHint(dismissed)).toBe(dismissed);
  });

  it("applySuggestion 和已有领域重名时并进那个领域，不建第二个同名的", () => {
    const layout = layoutOf({
      areas: [{ id: "old", name: "数学", items: ["chat:a.jsonl"] }],
      loose: ["subject:a", "subject:b", "canvas:x"],
    });
    const applied = applySuggestion(layout, [
      { id: "m", name: "数学", items: ["subject:a", "subject:b"] },
    ]);
    expect(applied.areas).toEqual([
      { id: "old", name: "数学", items: ["chat:a.jsonl", "subject:a", "subject:b"] },
    ]);
    expect(applied.loose).toEqual(["canvas:x"]);
    expect(applied.hint).toBe("done");
  });

  it("importFolders 每个文件夹变同名领域，id 沿用，对话变 chat: 文件名，空文件夹也搬，同一条留第一处，搬两次一样", () => {
    const layout = layoutOf({ loose: ["canvas:a"] });
    const folders = [
      { id: "f1", name: "考研", files: ["/home/sessions/2026-01-01_a.jsonl", "/home/sessions/2026-01-01_b.jsonl"] },
      { id: "f2", name: "工作", files: ["/home/sessions/2026-01-01_a.jsonl", "C:\\sessions\\c.jsonl"] },
      { id: "f3", name: "空", files: [] },
    ];
    const once = importFolders(layout, folders);
    expect(once.areas).toEqual([
      { id: "f1", name: "考研", items: ["chat:2026-01-01_a.jsonl", "chat:2026-01-01_b.jsonl"] },
      { id: "f2", name: "工作", items: ["chat:c.jsonl"] },
      { id: "f3", name: "空", items: [] },
    ]);
    expect(once.loose).toEqual(["canvas:a"]);
    const twice = importFolders(once, folders);
    expect(twice).toBe(once);
    const sameId = importFolders(once, [{ id: "f1", name: "改名", files: ["x.jsonl"] }]);
    expect(sameId).toBe(once);
  });
});

describe("groupSidebar", () => {
  function groupEntry(key: string, over: Partial<{ today: boolean; waiting: string | null; busy: boolean }> = {}) {
    return { key, today: false, waiting: null, busy: false, ...over };
  }

  it("没有 layout 时全在 loose", () => {
    const entries = [groupEntry("canvas:a"), groupEntry("canvas:b")];
    expect(groupSidebar(entries, null)).toEqual({ pins: [], areas: [], loose: entries });
  });

  it("置顶的只出现在 pins，领域里的项不含置顶；空领域照列；今天/待答/在忙按不含置顶的算", () => {
    const entries = [
      groupEntry("canvas:a", { today: true, waiting: "wa", busy: true }),
      groupEntry("canvas:b"),
      groupEntry("canvas:c", { today: true, waiting: "wc", busy: true }),
    ];
    const layout = layoutOf({
      pins: ["canvas:a"],
      areas: [
        { id: "one", name: "甲", items: ["canvas:a", "canvas:b"] },
        { id: "two", name: "乙", items: ["canvas:c"] },
        { id: "empty", name: "空", items: [] },
      ],
      loose: ["canvas:missing"],
    });
    const grouped = groupSidebar(entries, layout);
    expect(grouped.pins).toEqual([{ entry: entries[0], areaName: "甲" }]);
    expect(grouped.areas[0]).toEqual({
      id: "one",
      name: "甲",
      entries: [entries[1]],
      today: false,
      waiting: false,
      busy: false,
    });
    expect(grouped.areas[1]).toEqual({
      id: "two",
      name: "乙",
      entries: [entries[2]],
      today: true,
      waiting: true,
      busy: true,
    });
    expect(grouped.areas[2]).toEqual({
      id: "empty",
      name: "空",
      entries: [],
      today: false,
      waiting: false,
      busy: false,
    });
    expect(grouped.loose).toEqual([]);
  });

  it("科目没了画布还在：画布留在原来的领域和位置，置顶的也跟着科目那一项", () => {
    const entries = [
      { key: "canvas:other", subjectId: null },
      { key: "canvas:home", subjectId: "math" },
    ];
    const layout = layoutOf({
      pins: ["subject:math"],
      areas: [{ id: "one", name: "甲", items: ["subject:math", "canvas:other"] }],
    });
    const grouped = groupSidebar(entries, layout);
    expect(grouped.pins).toEqual([{ entry: entries[1], areaName: "甲" }]);
    expect(grouped.areas[0]?.entries).toEqual([entries[0]]);
    expect(grouped.loose).toEqual([]);
    const unpinned = groupSidebar(entries, layoutOf({ areas: [{ id: "one", name: "甲", items: ["subject:math", "canvas:other"] }] }));
    expect(unpinned.areas[0]?.entries).toEqual([entries[1], entries[0]]);
    const subjectThere = groupSidebar(entries, layoutOf({ loose: ["subject:math", "canvas:other"] }));
    expect(subjectThere.loose).toEqual([entries[1], entries[0]]);
  });

  it("不在 layout 里的新项放 loose 最前；pins 里没有的项跳过", () => {
    const entries = [groupEntry("canvas:new"), groupEntry("canvas:a")];
    const layout = layoutOf({ pins: ["canvas:gone"], loose: ["canvas:a"] });
    const grouped = groupSidebar(entries, layout);
    expect(grouped.pins).toEqual([]);
    expect(grouped.loose.map((entry) => entry.key)).toEqual(["canvas:new", "canvas:a"]);
  });
});

describe("suggestAreas", () => {
  const entries = [
    item("subject:math", "math"),
    item("subject:prog", "prog"),
    item("subject:sys", "sys"),
    item("subject:other", "other"),
    item("canvas:note", "math"),
  ];
  const layers = {
    math: "A 数学与理论基础",
    prog: "A 数学与理论基础",
    sys: "B 计算系统",
    other: "",
  };

  it("去掉开头单个字母和空格，同名的合一组，按层的原顺序，只收 loose 里的科目", () => {
    const layout = layoutOf({ loose: ["subject:math", "subject:prog", "subject:sys", "canvas:note"] });
    expect(suggestAreas(entries, layers, layout)).toEqual([
      { id: "suggested-1", name: "数学与理论基础", items: ["subject:math", "subject:prog"] },
      { id: "suggested-2", name: "计算系统", items: ["subject:sys"] },
    ]);
    expect(suggestAreas(entries, layers)).toHaveLength(2);
  });

  it("不足两个科目、hint 是 done 返回空；只有搬来的领域（没 hint）照样建议", () => {
    const one = layoutOf({ loose: ["subject:math"] });
    expect(suggestAreas(entries, layers, one)).toEqual([]);
    const hasAreas = layoutOf({ areas: [{ id: "a", name: "甲", items: [] }], loose: ["subject:math", "subject:sys"] });
    expect(suggestAreas(entries, layers, hasAreas)).toHaveLength(2);
    expect(importFolders(layoutOf({ loose: ["subject:math", "subject:sys"] }), [{ id: "old", name: "搬来的", files: [] }]).hint).toBeUndefined();
    const done = layoutOf({ loose: ["subject:math", "subject:sys"], hint: "done" });
    expect(suggestAreas(entries, layers, done)).toEqual([]);
  });
});

describe("随机操作 200 步再逐步撤销", () => {
  it("项一个不少、不重复，pins 都是真的项，撤销回到开始", () => {
    let seed = 20270101;
    const next = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed;
    };
    const keys = Array.from({ length: 8 }, (_, index) => `canvas:k${index}`);
    const initial = layoutOf({
      pins: [keys[0]!, keys[3]!],
      areas: [
        { id: "a", name: "甲", items: [keys[0]!, keys[1]!, keys[2]!] },
        { id: "b", name: "乙", items: [keys[3]!, keys[4]!] },
      ],
      loose: [keys[5]!, keys[6]!, keys[7]!],
    });
    let layout = initial;
    const snapshots: SidebarLayout[] = [];
    const areaIds: string[] = ["a", "b"];
    for (let step = 0; step < 200; step += 1) {
      snapshots.push(layout);
      const roll = next() % 10;
      const key = keys[next() % keys.length]!;
      const areaId = areaIds[next() % areaIds.length]!;
      const otherArea = areaIds[next() % areaIds.length]!;
      const beforeKey = keys[next() % keys.length]!;
      if (roll === 0) {
        const id = `area-${step}`;
        areaIds.push(id);
        layout = createArea(layout, { id, name: `领域 ${step}` });
      } else if (roll === 1) {
        layout = renameArea(layout, { id: areaId, name: `改名 ${step}` });
      } else if (roll === 2) {
        layout = deleteArea(layout, { id: areaId });
        const at = areaIds.indexOf(areaId);
        if (at >= 0) areaIds.splice(at, 1);
      } else if (roll === 3) {
        layout = moveArea(layout, { id: areaId, before: otherArea === areaId ? null : otherArea });
      } else if (roll === 4 || roll === 5) {
        const area = roll === 4 ? null : areaId;
        layout = moveItem(layout, { key, area, before: next() % 3 === 0 ? null : beforeKey });
      } else if (roll === 6) {
        layout = pinItem(layout, { key, before: next() % 2 === 0 ? null : beforeKey });
      } else if (roll === 7) {
        layout = unpinItem(layout, { key });
      } else if (roll === 8) {
        layout = dismissHint(layout);
      } else {
        layout = applySuggestion(layout, []);
      }
      const members = [...layout.areas.flatMap((area) => area.items), ...layout.loose];
      expect(new Set(members).size, `step ${step}`).toBe(members.length);
      expect([...members].sort(), `step ${step}`).toEqual([...keys].sort());
      expect(new Set(layout.pins).size, `step ${step}`).toBe(layout.pins.length);
      for (const pinned of layout.pins) {
        expect(members.includes(pinned), `step ${step} pin ${pinned}`).toBe(true);
      }
    }
    for (let step = snapshots.length - 1; step >= 0; step -= 1) {
      const target = snapshots[step]!;
      layout = applySidebarLayoutOp(layout, { op: "replace", expect: layout, next: target });
      expect(sameSidebarLayout(layout, target)).toBe(true);
    }
    expect(layout).toEqual(initial);
  });
});

describe("suggestAreas 的领域顺序", () => {
  it("按知识地图的层排，不看科目读进来的先后", () => {
    const areas = suggestAreas(
      [{ key: "subject:sys" }, { key: "subject:math" }],
      { sys: "B 系统", math: "A 基础" },
    );
    expect(areas.map((area) => area.name)).toEqual(["基础", "系统"]);
  });
});
