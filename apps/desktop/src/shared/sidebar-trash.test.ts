import { describe, expect, it } from "vitest";
import {
  applySidebarLayoutOp,
  applySuggestion,
  deleteArea,
  groupSidebar,
  insertNew,
  isSidebarRequest,
  isSubjectTrashed,
  layoutItemKeys,
  moveItem,
  normalizeSidebarLayout,
  parseSidebarLayout,
  renameArea,
  restoreItem,
  sameSidebarLayout,
  seedLayout,
  serializeSidebarLayout,
  suggestAreas,
  trashItem,
  trashedSubjects,
  type SidebarLayout,
} from "./sidebar-layout.js";

function layoutOf(over: Partial<SidebarLayout> = {}): SidebarLayout {
  return { version: 1, pins: [], areas: [], loose: [], ...over };
}

describe("sidebar.json 的 trashed 字段", () => {
  it("老文件没有 trashed 照样读，写回去没有这个字段；有 trashed 的读写保留，坏条目跳过不丢别的", () => {
    const old = JSON.stringify({ version: 1, pins: [], areas: [], loose: ["canvas:a"], extra: 1 });
    const parsedOld = parseSidebarLayout(old);
    expect(parsedOld.ok).toBe(true);
    if (!parsedOld.ok) return;
    expect(parsedOld.layout.trashed).toBeUndefined();
    expect(serializeSidebarLayout(parsedOld.layout)).toBe(
      `${JSON.stringify({ version: 1, pins: [], areas: [], loose: ["canvas:a"], extra: 1 }, null, 2)}\n`,
    );
    const withTrash = parseSidebarLayout(
      JSON.stringify({
        version: 1,
        pins: ["subject:math"],
        areas: [{ id: "a", name: "甲", items: ["subject:math", "canvas:a"] }],
        loose: ["canvas:b"],
        trashed: [
          { key: "subject:math", at: "2027-01-01T00:00:00.000Z" },
          { key: "canvas:a", at: "坏键" },
          { key: "subject:math", at: "重复" },
          { key: "subject:x" },
          "bad",
        ],
        future: true,
      }),
    );
    expect(withTrash.ok).toBe(true);
    if (!withTrash.ok) return;
    expect(withTrash.layout.trashed).toEqual([{ key: "subject:math", at: "2027-01-01T00:00:00.000Z" }]);
    expect(withTrash.layout.pins).toEqual(["subject:math"]);
    expect(withTrash.layout.areas[0]?.items).toEqual(["subject:math", "canvas:a"]);
    expect(withTrash.layout.loose).toEqual(["canvas:b"]);
    expect(withTrash.layout.rest).toEqual({ future: true });
    const round = parseSidebarLayout(serializeSidebarLayout(withTrash.layout));
    expect(round.ok).toBe(true);
    if (round.ok) expect(round.layout).toEqual(withTrash.layout);

    const badTrashed = parseSidebarLayout(
      JSON.stringify({ version: 1, pins: [], areas: [], loose: ["canvas:a"], trashed: "坏" }),
    );
    expect(badTrashed.ok).toBe(true);
    if (badTrashed.ok) {
      expect(badTrashed.layout.loose).toEqual(["canvas:a"]);
      expect(badTrashed.layout.trashed).toBeUndefined();
    }
  });

  it("isSubjectTrashed 和 trashedSubjects：带名字和时间，科目页不在了不列", () => {
    const layout = layoutOf({
      loose: ["subject:math", "subject:gone"],
      trashed: [
        { key: "subject:math", at: "2027-01-01T00:00:00.000Z" },
        { key: "subject:gone", at: "2027-01-02T00:00:00.000Z" },
        { key: "subject:never", at: "2027-01-03T00:00:00.000Z" },
      ],
    });
    expect(isSubjectTrashed(layout, "math")).toBe(true);
    expect(isSubjectTrashed(layout, "other")).toBe(false);
    expect(isSubjectTrashed(null, "math")).toBe(false);
    expect(
      trashedSubjects(layout, [
        { id: "math", title: "数学" },
        { id: "other", title: "别的" },
      ]),
    ).toEqual([{ id: "math", title: "数学", at: "2027-01-01T00:00:00.000Z" }]);
    expect(
      trashedSubjects(layout, [
        { slug: "math", title: "数学" },
        { slug: "gone", title: "旧科" },
      ]).map((item) => [item.id, item.title]),
    ).toEqual([
      ["math", "数学"],
      ["gone", "旧科"],
    ]);
    expect(trashedSubjects(null, [{ id: "math", title: "数学" }])).toEqual([]);
  });
});

describe("trashItem / restoreItem", () => {
  it("领域中间、置顶、未归类移走再恢复，位置都一样", () => {
    const base = layoutOf({
      pins: ["subject:top", "canvas:x"],
      areas: [
        { id: "a", name: "甲", items: ["canvas:a", "subject:mid", "canvas:b"] },
        { id: "b", name: "乙", items: ["subject:loose1"] },
      ],
      loose: ["subject:loose", "canvas:z"],
    });
    for (const key of ["subject:top", "subject:mid", "subject:loose1", "subject:loose"]) {
      const trashed = trashItem(base, { key, at: "2027-01-01T00:00:00.000Z" });
      expect(isSubjectTrashed(trashed, key.slice("subject:".length))).toBe(true);
      expect(layoutItemKeys(trashed)).toEqual(layoutItemKeys(base));
      expect(trashed.pins).toEqual(base.pins);
      expect(trashed.areas).toEqual(base.areas);
      expect(trashed.loose).toEqual(base.loose);
      const restored = restoreItem(trashed, { key });
      expect(restored).toEqual(base);
      expect(sameSidebarLayout(restored, base)).toBe(true);
    }
  });

  it("领域被删了、改了名、别的项挪过位置以后再恢复", () => {
    const base = layoutOf({
      pins: ["subject:mid"],
      areas: [{ id: "a", name: "甲", items: ["canvas:1", "subject:mid", "canvas:2"] }],
      loose: ["canvas:3"],
    });
    const trashed = trashItem(base, { key: "subject:mid", at: "t1" });
    expect(deleteArea(trashed, { id: "a" }).loose).toEqual(["canvas:1", "subject:mid", "canvas:2", "canvas:3"]);
    const restoredAfterDelete = restoreItem(deleteArea(trashed, { id: "a" }), { key: "subject:mid" });
    expect(restoredAfterDelete.pins).toEqual(["subject:mid"]);
    expect(restoredAfterDelete.loose).toEqual(["canvas:1", "subject:mid", "canvas:2", "canvas:3"]);
    const renamed = renameArea(trashed, { id: "a", name: "新甲" });
    const moved = moveItem(renamed, { key: "canvas:2", area: "a", before: "canvas:1" });
    const restored = restoreItem(moved, { key: "subject:mid" });
    expect(restored.areas[0]).toEqual({ id: "a", name: "新甲", items: ["canvas:2", "canvas:1", "subject:mid"] });
    expect(restored.pins).toEqual(["subject:mid"]);
  });

  it("只收 subject: 键，别的键拒绝；重复移走/恢复不动", () => {
    const layout = layoutOf({ loose: ["subject:math", "canvas:a"] });
    expect(() => trashItem(layout, { key: "canvas:a", at: "t" })).toThrow();
    expect(() => restoreItem(layout, { key: "canvas:a" })).toThrow();
    const once = trashItem(layout, { key: "subject:math", at: "t" });
    expect(trashItem(once, { key: "subject:math", at: "t2" })).toBe(once);
    expect(restoreItem(layout, { key: "subject:math" })).toBe(layout);
    expect(restoreItem(once, { key: "subject:math" }).trashed).toBeUndefined();
    const fromMissing = trashItem(layoutOf({ loose: ["canvas:a"] }), { key: "subject:math", at: "t" });
    expect(fromMissing.loose).toEqual(["canvas:a", "subject:math"]);
    expect(fromMissing.trashed).toEqual([{ key: "subject:math", at: "t" }]);
  });

  it("请求守卫只收 subject: 的 trashItem / restoreItem，bad 字段拒绝", () => {
    for (const valid of [
      { kind: "sidebar.update", op: "trashItem", key: "subject:math" },
      { kind: "sidebar.update", op: "trashItem", key: "subject:math", at: "2027-01-01T00:00:00.000Z" },
      { kind: "sidebar.update", op: "restoreItem", key: "subject:math" },
    ]) {
      expect(isSidebarRequest(valid), JSON.stringify(valid)).toBe(true);
    }
    for (const bad of [
      { kind: "sidebar.update", op: "trashItem", key: "canvas:a" },
      { kind: "sidebar.update", op: "trashItem", key: "course:a" },
      { kind: "sidebar.update", op: "trashItem", key: "subject:" },
      { kind: "sidebar.update", op: "trashItem", key: "subject:math", at: 1 },
      { kind: "sidebar.update", op: "trashItem", key: "subject:math", extra: 1 },
      { kind: "sidebar.update", op: "restoreItem", key: "canvas:a" },
      { kind: "sidebar.update", op: "restoreItem", key: "subject:math", extra: 1 },
      { kind: "sidebar.update", op: "trashItem" },
      { kind: "sidebar.update", op: "restoreItem" },
    ]) {
      expect(isSidebarRequest(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("trashed 和别处操作不冲突", () => {
  const entries = [
    { key: "subject:math", subjectId: "math", today: true },
    { key: "subject:prog", subjectId: "prog" },
    { key: "subject:sys", subjectId: "sys" },
    { key: "canvas:math-extra", subjectId: "math" },
  ];
  const layout = layoutOf({
    loose: ["subject:math", "subject:prog", "subject:sys", "canvas:math-extra"],
  });
  const withTrash = trashItem(layout, { key: "subject:math", at: "t" });

  it("insertNew / seed 不会把已经在回收站的科目再插一遍", () => {
    expect(insertNew(withTrash, entries)).toBe(withTrash);
    const seeded = seedLayout(entries);
    expect(seeded.loose).toContain("subject:math");
  });

  it("applySuggestion / suggestAreas 不出现它；groupSidebar 隐藏科目项但同一科别的画布还在", () => {
    const layers = { math: "A 数学", prog: "A 数学", sys: "B 系统" };
    expect(suggestAreas(entries, layers, withTrash).flatMap((area) => area.items)).not.toContain("subject:math");
    expect(applySuggestion(withTrash, [{ id: "s", name: "建议", items: ["subject:math"] }]).loose).toContain("subject:math");
    const grouped = groupSidebar(entries, withTrash);
    expect(grouped.loose.map((entry) => entry.key)).not.toContain("subject:math");
    expect(grouped.loose.map((entry) => entry.key)).toContain("canvas:math-extra");
    expect(grouped.loose.map((entry) => entry.key)).toContain("subject:prog");
  });

  it("随机操作 200 步（含移到回收站和恢复）再逐步撤销，和原来一样", () => {
    let seed = 20270102;
    const next = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed;
    };
    const keys = Array.from({ length: 6 }, (_, index) => `subject:s${index}`);
    const initial = layoutOf({
      pins: [keys[0]!, keys[2]!],
      areas: [
        { id: "a", name: "甲", items: [keys[0]!, keys[1]!, keys[2]!] },
        { id: "b", name: "乙", items: [keys[3]!] },
      ],
      loose: [keys[4]!, keys[5]!],
    });
    let layout = initial;
    const snapshots: SidebarLayout[] = [];
    const areaIds = ["a", "b"];
    const trashTimes = new Map<string, string>();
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
        layout = applySidebarLayoutOp(layout, { op: "createArea", id, name: `领域 ${step}` });
      } else if (roll === 1) {
        layout = applySidebarLayoutOp(layout, { op: "renameArea", id: areaId, name: `改名 ${step}` });
      } else if (roll === 2) {
        layout = applySidebarLayoutOp(layout, { op: "deleteArea", id: areaId });
        const at = areaIds.indexOf(areaId);
        if (at >= 0) areaIds.splice(at, 1);
      } else if (roll === 3) {
        layout = applySidebarLayoutOp(layout, { op: "moveArea", id: areaId, before: otherArea === areaId ? null : otherArea });
      } else if (roll === 4 || roll === 5) {
        const area = roll === 4 ? null : areaId;
        layout = applySidebarLayoutOp(layout, { op: "moveItem", key, area, before: next() % 3 === 0 ? null : beforeKey });
      } else if (roll === 6) {
        layout = applySidebarLayoutOp(layout, { op: "pinItem", key, before: next() % 2 === 0 ? null : beforeKey });
      } else if (roll === 7) {
        layout = applySidebarLayoutOp(layout, { op: "unpinItem", key });
      } else if (roll === 8) {
        const at = `2027-01-${String((step % 28) + 1).padStart(2, "0")}T00:00:00.000Z`;
        if (isSubjectTrashed(layout, key)) {
          layout = applySidebarLayoutOp(layout, { op: "restoreItem", key });
          trashTimes.delete(key);
        } else {
          layout = applySidebarLayoutOp(layout, { op: "trashItem", key, at });
          trashTimes.set(key, at);
        }
      } else {
        layout = applySidebarLayoutOp(layout, { op: "dismissHint" });
      }
      const members = [...layout.areas.flatMap((area) => area.items), ...layout.loose];
      expect(new Set(members).size, `step ${step}`).toBe(members.length);
      expect([...members].sort(), `step ${step}`).toEqual([...keys].sort());
      for (const pinned of layout.pins) expect(members, `step ${step} pin ${pinned}`).toContain(pinned);
      for (const entry of layout.trashed ?? []) {
        expect(members, `step ${step} trashed ${entry.key}`).toContain(entry.key);
        expect(trashTimes.get(entry.key)).toBe(entry.at);
      }
      expect(normalizeSidebarLayout(layout)).toEqual(layout);
    }
    for (let step = snapshots.length - 1; step >= 0; step -= 1) {
      const target = snapshots[step]!;
      layout = applySidebarLayoutOp(layout, { op: "replace", expect: layout, next: target });
      expect(sameSidebarLayout(layout, target)).toBe(true);
    }
    expect(layout).toEqual(initial);
    const fromBad = layoutOf({ loose: ["subject:a"], trashed: [{ key: "subject:a", at: "t" }] });
    expect(restoreItem(fromBad, { key: "subject:a" })).toEqual(layoutOf({ loose: ["subject:a"] }));
  });
});
