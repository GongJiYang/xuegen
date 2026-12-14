import { describe, expect, it } from "vitest";
import type {
  ConceptChip,
  CourseOutline,
  LessonMark,
  OutlineChapter,
  OutlineSection,
  SubjectOutlineView,
} from "../subject/outline-view.js";
import { pyramidTree } from "./pyramid-tree.js";

const TODAY = "2026-12-14";

function mark(id: string, date: string, state: LessonMark["state"]): LessonMark {
  return { id, date, dateLabel: date.slice(5), state };
}

function chip(title: string, path: string): ConceptChip {
  return { title, path, pages: "" };
}

function sec(
  label: string,
  title: string,
  lessons: LessonMark[],
  concepts: ConceptChip[] = [],
): OutlineSection {
  return { label, title, from: 0, to: 0, lessons, afterReads: [], concepts };
}

function chap(
  label: string,
  title: string,
  sections: OutlineSection[],
  state: OutlineChapter["state"],
): OutlineChapter {
  return { label, title, from: 0, to: 0, sections, state, status: "", donePages: 0 };
}

function unstarted(label: string, title: string): OutlineChapter {
  return chap(label, title, [sec(`${label} §1`, "", [])], "none");
}

const SIX: ConceptChip[] = [
  chip("子集证明", "concepts/041-subset.md"),
  chip("反例", "concepts/042-counter.md"),
  chip("穷举", "concepts/043-cases.md"),
  chip("归纳", "concepts/044-induction.md"),
  chip("构造", "concepts/045-build.md"),
  chip("分类", "concepts/046-split.md"),
];

function chapters(): OutlineChapter[] {
  return [
    chap(
      "Ch1",
      "命题",
      [sec("§1.2", "集合", [mark("D1", "2026-12-01", "done")], [chip("子集", "concepts/010-subset.md")])],
      "done",
    ),
    chap(
      "Ch2",
      "复合命题",
      [
        sec(
          "§2.1",
          "逻辑等价",
          [mark("D2", "2026-12-03", "done")],
          [chip("德摩根律", "concepts/020-demorgan.md")],
        ),
      ],
      "done",
    ),
    chap(
      "Ch3",
      "量化命题",
      [
        sec(
          "§3.1",
          "谓词",
          [mark("D3", "2026-12-05", "done")],
          [chip("全称量词", "concepts/030-universal.md")],
        ),
        sec("§3.2", "量词否定", [mark("D4", "2026-12-07", "done")]),
        sec("§3.3", "量词推理", [mark("D5", "2026-12-09", "done")]),
      ],
      "done",
    ),
    chap(
      "Ch4",
      "基本证明",
      [
        sec("§4.1", "证明方法", [mark("D6", "2026-12-12", "done")], SIX),
        sec("§4.2", "反证法", []),
        sec("§4.5", "归纳", [mark("D7", TODAY, "planned")]),
        sec(
          "§4.6",
          "强归纳",
          [mark("D7", TODAY, "planned")],
          [chip("强归纳法", "concepts/040-strong.md")],
        ),
        sec("§4.7", "良序", [mark("D7", TODAY, "planned")]),
      ],
      "partial",
    ),
    unstarted("Ch5", "关系"),
    unstarted("Ch6", "函数"),
    unstarted("Ch7", "图论"),
    unstarted("Ch8", "树"),
    unstarted("Ch9", "计数"),
    unstarted("Ch10", "概率"),
  ];
}

function course(overrides: Partial<CourseOutline> = {}): CourseOutline {
  return {
    slug: "discrete-math-epp",
    title: "离散数学",
    book: "epp",
    bookTitle: "离散数学（Epp, 5th ed）",
    short: "Epp",
    summary: "",
    next: null,
    chapters: chapters(),
    skips: [],
    ...overrides,
  };
}

function view(one: CourseOutline): SubjectOutlineView {
  return { title: "离散数学", courses: [one], concepts: [] };
}

const tree = pyramidTree(view(course()), "离散数学", TODAY)!;

describe("pyramidTree：根", () => {
  it("根是科目，状态 root，key 固定", () => {
    expect(tree.root).toMatchObject({
      key: "root",
      label: "离散数学",
      level: 0,
      state: "root",
    });
  });

  it("第一门有书的课就是这门课", () => {
    const noBook = course({ book: null, bookTitle: null, short: null, chapters: [] });
    const both = { ...view(course()), courses: [noBook, course()] };
    expect(pyramidTree(both, "离散数学", TODAY)?.lessonsDone).toBe(6);
  });

  it("没有有书的课返回 null", () => {
    const noBook = course({ book: null, bookTitle: null, short: null });
    expect(pyramidTree(view(noBook), "离散数学", TODAY)).toBeNull();
  });
});

describe("pyramidTree：章", () => {
  it("学过的 done、今天有课的 now、末尾连续的没课章合成一个节点", () => {
    expect(tree.root.children.map((node) => [node.key, node.label, node.state])).toEqual([
      ["ch-Ch1 命题", "Ch1 命题", "done"],
      ["ch-Ch2 复合命题", "Ch2 复合命题", "done"],
      ["ch-Ch3 量化命题", "Ch3 量化命题", "done"],
      ["ch-Ch4 基本证明", "Ch4 基本证明", "now"],
      ["rest", "Ch5–Ch10 未学", "todo"],
    ]);
    expect(tree.root.children[4]!.children).toEqual([]);
  });

  it("非 todo 章之间夹着的 todo 章单独保留、不展开", () => {
    const gap = chap("Ch2", "复合命题", [sec("§2.1", "逻辑等价", [])], "none");
    const tail = chap(
      "Ch3",
      "量化命题",
      [sec("§3.1", "谓词", [mark("D1", "2026-12-01", "done")])],
      "done",
    );
    const one = pyramidTree(
      view(course({ chapters: [chapters()[0]!, gap, tail] })),
      "离散数学",
      TODAY,
    )!;
    expect(one.root.children.map((node) => [node.label, node.state, node.children.length])).toEqual([
      ["Ch1 命题", "done", 1],
      ["Ch2 复合命题", "todo", 0],
      ["Ch3 量化命题", "done", 1],
    ]);
  });

  it("末尾只剩一章没学时写「Ch5 未学」", () => {
    const one = pyramidTree(
      view(course({ chapters: chapters().slice(0, 5) })),
      "离散数学",
      TODAY,
    )!;
    expect(one.root.children.map((node) => [node.key, node.label])).toEqual([
      ["ch-Ch1 命题", "Ch1 命题"],
      ["ch-Ch2 复合命题", "Ch2 复合命题"],
      ["ch-Ch3 量化命题", "Ch3 量化命题"],
      ["ch-Ch4 基本证明", "Ch4 基本证明"],
      ["rest", "Ch5 未学"],
    ]);
  });

  it("一章都没学时全部合成一个节点", () => {
    const none = pyramidTree(
      view(course({ chapters: chapters().slice(4) })),
      "离散数学",
      TODAY,
    )!;
    expect(none.root.children).toEqual([
      { key: "rest", label: "Ch5–Ch10 未学", level: 1, state: "todo", children: [] },
    ]);
  });

  it("章标题超过 18 字截成前 17 字加省略号", () => {
    const long = chap(
      "Ch1",
      "命题集合函数关系图与树的基础结构",
      [sec("§1.1", "命题", [mark("D1", "2026-12-01", "done")])],
      "done",
    );
    const one = pyramidTree(view(course({ chapters: [long] })), "离散数学", TODAY)!;
    const label = one.root.children[0]!.label;
    expect(label).toBe("Ch1 命题集合函数关系图与树的基…");
    expect(label).toHaveLength(18);
  });

  it("刚好 18 字不截", () => {
    const exact = chap(
      "Ch1",
      "命题集合函数关系图与树的基础",
      [sec("§1.1", "命题", [mark("D1", "2026-12-01", "done")])],
      "done",
    );
    const one = pyramidTree(view(course({ chapters: [exact] })), "离散数学", TODAY)!;
    expect(one.root.children[0]!.label).toBe("Ch1 命题集合函数关系图与树的基础");
  });
});

describe("pyramidTree：节与知识点", () => {
  it("只列有课次的节，今天有课的节为 now", () => {
    const ch4 = tree.root.children[3]!;
    expect(ch4.children.map((node) => [node.key, node.state])).toEqual([
      ["sec-§4.1 证明方法", "done"],
      ["sec-§4.5 归纳", "now"],
      ["sec-§4.6 强归纳", "now"],
      ["sec-§4.7 良序", "now"],
    ]);
  });

  it("一节课超过 4 个知识点：留前 3 个加一个 +3", () => {
    const section = tree.root.children[3]!.children[0]!;
    expect(section.children.map((node) => node.label)).toEqual(["子集证明", "反例", "穷举", "+3"]);
    const more = section.children[3]!;
    expect(more).toMatchObject({
      key: "sec-§4.1 证明方法-more",
      level: 3,
      state: "done",
      children: [],
    });
    expect(section.children[0]!.path).toBe("concepts/041-subset.md");
  });

  it("now 节下已有的知识点算 done", () => {
    const section = tree.root.children[3]!.children[2]!;
    expect(section.children).toEqual([
      {
        key: "c-concepts/040-strong.md",
        label: "强归纳法",
        level: 3,
        state: "done",
        children: [],
        path: "concepts/040-strong.md",
      },
    ]);
  });

  it("知识点不多于 4 个时不加 +n", () => {
    const ch1 = tree.root.children[0]!;
    expect(ch1.children[0]!.children.map((node) => node.label)).toEqual(["子集"]);
  });
});

describe("pyramidTree：计数与摘要", () => {
  it("学过课次、知识点数（不含 +n）、今天要上的节数与摘要", () => {
    expect(tree.lessonsDone).toBe(6);
    expect(tree.concepts).toBe(7);
    expect(tree.todaySections).toBe(3);
    expect(tree.summary).toBe("学到哪了 · 离散数学 · 学过 6 课 · 7 个知识点 · 今天 +3 节");
  });

  it("今天没课时摘要不带今天那段", () => {
    const quiet = pyramidTree(
      view(course({ chapters: chapters().slice(0, 4) })),
      "离散数学",
      "2026-12-20",
    )!;
    expect(quiet.todaySections).toBe(0);
    expect(quiet.summary).toBe("学到哪了 · 离散数学 · 学过 6 课 · 7 个知识点");
  });
});

describe("pyramidTree：只展开一章", () => {
  it("focus:auto 展开今天那章，其余章没有子节点、label 后面标着这一章的知识点数", () => {
    const one = pyramidTree(view(course()), "离散数学", TODAY, { focus: "auto" })!;
    const chaptersOf = one.root.children;
    expect(chaptersOf.map((node) => node.children.length)).toEqual([0, 0, 0, 4, 0]);
    expect(chaptersOf[3]!.label).toBe("Ch4 基本证明");
    expect(chaptersOf[3]!.expandable).toBeUndefined();
    expect(chaptersOf[0]!.label).toBe("Ch1 命题（1）");
    expect(chaptersOf[0]!.expandable).toBe(true);
    expect(chaptersOf[1]!.label).toBe("Ch2 复合命题（1）");
    expect(chaptersOf[2]!.label).toBe("Ch3 量化命题（1）");
    expect(chaptersOf[4]!.label).toBe("Ch5–Ch10 未学");
    expect(chaptersOf[4]!.expandable).toBeUndefined();
  });

  it("给章 key 就展开那一章", () => {
    const one = pyramidTree(view(course()), "离散数学", TODAY, { focus: "ch-Ch3 量化命题" })!;
    expect(one.root.children.map((node) => node.children.length)).toEqual([0, 0, 3, 0, 0]);
    expect(one.root.children[2]!.label).toBe("Ch3 量化命题");
    expect(one.root.children[3]!.label).toBe("Ch4 基本证明（4）");
    expect(one.root.children[3]!.expandable).toBe(true);
  });

  it("没有 now 章时展开最后一个 done 章", () => {
    const one = pyramidTree(view(course()), "离散数学", "2026-12-20", { focus: "auto" })!;
    expect(one.root.children.map((node) => [node.label, node.children.length])).toEqual([
      ["Ch1 命题（1）", 0],
      ["Ch2 复合命题（1）", 0],
      ["Ch3 量化命题（1）", 0],
      ["Ch4 基本证明", 4],
      ["Ch5–Ch10 未学", 0],
    ]);
  });

  it("这一章没有知识点就不加括号", () => {
    const bare = chap(
      "Ch2",
      "复合命题",
      [sec("§2.1", "逻辑等价", [mark("D2", "2026-12-03", "done")])],
      "done",
    );
    const one = pyramidTree(
      view(course({ chapters: [chapters()[0]!, bare] })),
      "离散数学",
      TODAY,
      { focus: "ch-Ch1 命题" },
    )!;
    expect(one.root.children[1]!.label).toBe("Ch2 复合命题");
    expect(one.root.children[1]!.expandable).toBe(true);
  });

  it("摘要和计数仍按全树算", () => {
    const one = pyramidTree(view(course()), "离散数学", TODAY, { focus: "auto" })!;
    expect(one.summary).toBe(tree.summary);
    expect(one.concepts).toBe(tree.concepts);
    expect(one.lessonsDone).toBe(tree.lessonsDone);
    expect(one.todaySections).toBe(tree.todaySections);
  });

  it("不传 options 还是全树", () => {
    expect(tree.root.children.map((node) => node.children.length)).toEqual([1, 1, 3, 4, 0]);
  });
});

describe("pyramidTree：聚焦章里学过的节折起来", () => {
  const EIGHT = chap(
    "Ch4",
    "基本证明",
    [
      sec("§4.1", "证明方法", [mark("D1", "2026-12-12", "done")]),
      sec("§4.2", "反证法", [mark("D2", "2026-12-12", "done")]),
      sec("§4.3", "穷举", [mark("D3", "2026-12-12", "done")]),
      sec("§4.4", "构造", [mark("D4", "2026-12-12", "done")]),
      sec("§4.5", "归纳", [mark("D5", TODAY, "planned")]),
      sec("§4.6", "强归纳", [mark("D6", TODAY, "planned")]),
      sec("§4.7", "良序", [mark("D7", TODAY, "planned")]),
      sec("§4.8", "递归", [mark("D8", TODAY, "planned")]),
    ],
    "partial",
  );

  function focused(expandDone?: readonly string[]): NonNullable<ReturnType<typeof pyramidTree>> {
    return pyramidTree(
      view(course({ chapters: [chapters()[0]!, EIGHT] })),
      "离散数学",
      TODAY,
      expandDone === undefined ? { focus: "auto" } : { focus: "auto", expandDone },
    )!;
  }

  it("auto 聚焦今天那章：学过的节合成「已学 n 节」，排在今天要上的节前面", () => {
    const ch4 = focused().root.children[1]!;
    expect(
      ch4.children.map((node) => [
        node.key,
        node.label,
        node.level,
        node.state,
        node.children.length,
        node.expandable,
      ]),
    ).toEqual([
      ["ch-Ch4 基本证明-done", "已学 4 节", 2, "done", 0, true],
      ["sec-§4.5 归纳", "§4.5 归纳", 2, "now", 0, undefined],
      ["sec-§4.6 强归纳", "§4.6 强归纳", 2, "now", 0, undefined],
      ["sec-§4.7 良序", "§4.7 良序", 2, "now", 0, undefined],
      ["sec-§4.8 递归", "§4.8 递归", 2, "now", 0, undefined],
    ]);
  });

  it("expandDone 含这个节点时学过的节照原样列出来", () => {
    const ch4 = focused(["ch-Ch4 基本证明-done"]).root.children[1]!;
    expect(ch4.children.map((node) => node.key)).toEqual([
      "sec-§4.1 证明方法",
      "sec-§4.2 反证法",
      "sec-§4.3 穷举",
      "sec-§4.4 构造",
      "sec-§4.5 归纳",
      "sec-§4.6 强归纳",
      "sec-§4.7 良序",
      "sec-§4.8 递归",
    ]);
    expect(ch4.children.some((node) => node.key.endsWith("-done"))).toBe(false);
  });

  it("聚焦一个学过的章：节照旧全列，不折", () => {
    const one = pyramidTree(
      view(course({ chapters: [chapters()[0]!, EIGHT] })),
      "离散数学",
      TODAY,
      { focus: "ch-Ch1 命题" },
    )!;
    expect(one.root.children[0]!.children.map((node) => node.key)).toEqual(["sec-§1.2 集合"]);
    expect(one.root.children[0]!.children.some((node) => node.key.endsWith("-done"))).toBe(false);
    expect(one.root.children[1]!.children).toEqual([]);
  });
});
