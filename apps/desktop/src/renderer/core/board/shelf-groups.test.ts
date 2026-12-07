/**
 * 书房页按科目分组（shelf-1206 ①）：跟课读 → 书 / 导读行 → 没排的资料，组按
 * 总控面板的科目顺序；面板没给科目时按 slug 排；没有书的科目不出组；不属于
 * 任何科目的全进最后一组。
 */

import { describe, expect, it } from "vitest";
import type { CourseShelfRow, ShelfRow, UnplannedMaterial } from "./panel.js";
import { shelfGroups, type ShelfGroupItem } from "./shelf-groups.js";

function bookRow(over: Partial<ShelfRow> & { slug: string; subject: string | null }): ShelfRow {
  return {
    kind: "book",
    short: over.slug,
    title: over.slug,
    mode: "self",
    done: 0,
    total: 14,
    unit: "节",
    meta: "",
    warn: false,
    status: "reading",
    target: null,
    readMode: "self",
    cards: "off",
    progress: "0 / 14 节",
    lastDigest: null,
    line: "0 / 14 节",
    ...over,
  };
}

function courseRow(over: Partial<CourseShelfRow> & { slug: string; subject: string | null }): CourseShelfRow {
  return { short: over.slug, title: over.slug, unread: 1, meta: "课后读 1 条没读", ...over };
}

const CTM = courseRow({ slug: "CTM", subject: "programming-paradigms", unread: 3 });
const EPP = courseRow({ slug: "Epp", subject: "discrete-math", unread: 5 });
const EFFECTIVE_C = bookRow({ slug: "Effective C", subject: "c-systems-programming" });
const MODELS = bookRow({ slug: "Models", subject: null });
const DAVIES: UnplannedMaterial = {
  subject: "discrete-math",
  subjectTitle: "离散数学",
  title: "Davies",
  type: "书籍",
  role: "预习",
};

const SUBJECTS = [
  { id: "discrete-math", title: "离散数学" },
  { id: "programming-paradigms", title: "编程语言与编程范式" },
  { id: "c-systems-programming", title: "C 与系统编程" },
];

const INPUT = { rows: [EFFECTIVE_C, MODELS], courseRows: [CTM, EPP], unplanned: [DAVIES] };

function names(items: ShelfGroupItem[]): string[] {
  return items.map((item) =>
    item.kind === "course" ? item.row.title : item.kind === "book" ? item.row.title : item.item.title,
  );
}

describe("shelfGroups: 按科目分组", () => {
  it("组按 subjects 的顺序，组内是 跟课读 → 书 → 没排的资料；不属于科目的在最后", () => {
    const groups = shelfGroups({ ...INPUT, subjects: SUBJECTS });
    expect(groups.map((group) => group.title)).toEqual([
      "离散数学",
      "编程语言与编程范式",
      "C 与系统编程",
      "不属于科目",
    ]);
    expect(groups.map((group) => group.id)).toEqual([
      "discrete-math",
      "programming-paradigms",
      "c-systems-programming",
      null,
    ]);
    expect(names(groups[0]?.items ?? [])).toEqual(["Epp", "Davies"]);
    expect(names(groups[1]?.items ?? [])).toEqual(["CTM"]);
    expect(names(groups[2]?.items ?? [])).toEqual(["Effective C"]);
    expect(names(groups[3]?.items ?? [])).toEqual(["Models"]);
    expect(groups[0]?.items[0]?.kind).toBe("course");
    expect(groups[0]?.items[1]?.kind).toBe("unplanned");
    expect(groups[3]?.items[0]?.kind).toBe("book");
  });

  it("subjects 为 null 时按 slug 排，标题用 slug", () => {
    const groups = shelfGroups({ ...INPUT, subjects: null });
    expect(groups.map((group) => [group.id, group.title])).toEqual([
      ["c-systems-programming", "c-systems-programming"],
      ["discrete-math", "discrete-math"],
      ["programming-paradigms", "programming-paradigms"],
      [null, "不属于科目"],
    ]);
  });

  it("没有书的科目不出组；subjects 里没有的科目按字母序排在后面，标题用 slug", () => {
    const groups = shelfGroups({
      ...INPUT,
      subjects: [
        { id: "data-structures", title: "数据结构与算法" },
        { id: "discrete-math", title: "离散数学" },
      ],
    });
    expect(groups.map((group) => [group.id, group.title])).toEqual([
      ["discrete-math", "离散数学"],
      ["c-systems-programming", "c-systems-programming"],
      ["programming-paradigms", "programming-paradigms"],
      [null, "不属于科目"],
    ]);
  });

  it("不在 subjects 里的科目，标题用没排资料的 subjectTitle", () => {
    const groups = shelfGroups({
      rows: [MODELS],
      courseRows: [],
      unplanned: [DAVIES],
      subjects: [],
    });
    expect(groups.map((group) => [group.id, group.title])).toEqual([
      ["discrete-math", "离散数学"],
      [null, "不属于科目"],
    ]);
  });

  it("全空时没有组", () => {
    expect(shelfGroups({ rows: [], courseRows: [], unplanned: [], subjects: SUBJECTS })).toEqual([]);
  });
});
