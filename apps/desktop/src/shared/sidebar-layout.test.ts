import { describe, expect, it } from "vitest";
import {
  applyLayout,
  insertNew,
  isSidebarRequest,
  layoutItemKeys,
  parseSidebarLayout,
  seedLayout,
  serializeSidebarLayout,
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
    expect(parsed.layout.areas[0]?.items).toEqual(["course:c"]);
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
});
