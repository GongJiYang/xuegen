import { describe, expect, it } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasLessonEntry,
  type CanvasPatch,
} from "../../shared/canvas-doc.js";
import type { ShelfOverview } from "../../shared/shelf-overview.js";
import type { SubjectOutline } from "../../shared/subject-outline.js";
import { assignSection, unassignSection } from "./assign-section.js";
import type { LessonDeps } from "./lesson.js";

const NOW = "2026-12-22T10:00:00.000Z";

function cardNode(
  id: string,
  section: string,
  lesson?: string,
): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 480,
    height: 80,
    text: `## 卡${id}`,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: `卡${id}`, covers: [], paragraphs: ["正文"], terms: [] },
      source: { material: "m1", section, title: `§${section}` },
      at: NOW,
      ...(lesson === undefined ? {} : { lesson }),
    },
  };
}

function materialNode(): CanvasDocNode {
  return {
    id: "m1",
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 200,
    text: "# Stars",
    xuegen: {
      kind: "material",
      format: "pdf",
      title: "Stars",
      file: "raw/books/stars.md",
      shelf: "stars",
      pages: 100,
      status: "ready",
      sections: [
        { id: "s1", level: 2, title: "5.1 甲", from: 1, to: 20 },
        { id: "s2", level: 2, title: "5.2 乙", from: 21, to: 40 },
        { id: "s3", level: 2, title: "5.3 丙", from: 41, to: 60 },
      ],
    },
  };
}

function overview(): ShelfOverview {
  return {
    slug: "stars",
    title: "Stars",
    short: "Stars",
    slot: "planned",
    status: "reading",
    today: "2026-12-22",
    axis: { from: 1, to: 60 },
    chapters: [],
    nowPage: null,
    target: null,
    targetPage: null,
    coreRead: [],
    sections: [
      {
        index: 1,
        title: "§5.1 甲",
        from: 1,
        to: 20,
        lessons: [
          {
            course: "math",
            id: "D9",
            date: "2026-12-22",
            plannedDate: "2026-12-22",
            done: false,
            skim: false,
          },
          {
            course: "math",
            id: "D8",
            date: "2026-12-20",
            plannedDate: "2026-12-20",
            done: false,
            skim: false,
          },
        ],
        afterReads: [],
        blocks: { total: 0, read: 0, first: null, last: null, today: null },
      },
    ],
    toc: [
      {
        label: "Ch5",
        title: "Space",
        from: 1,
        to: 60,
        sections: [
          { label: "§5.1", title: "甲", from: 1, to: 20 },
          { label: "§5.2", title: "乙", from: 21, to: 40 },
          { label: "§5.3", title: "丙", from: 41, to: 60 },
        ],
      },
    ],
  };
}

function outline(): SubjectOutline {
  return {
    subject: { id: "astronomy", title: "天文学" },
    courses: [
      {
        slug: "math",
        title: "离散数学",
        book: "stars",
        lessons: [
          { id: "D9", date: "2026-12-22", plannedDate: "2026-12-22", done: false, content: "D9 主题" },
          { id: "D8", date: "2026-12-20", plannedDate: "2026-12-20", done: false, content: "D8 主题" },
        ],
        overview: overview(),
        skips: [],
      },
    ],
    concepts: [],
  };
}

function baseDoc(): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: "astronomy", now: NOW });
  doc.nodes = [
    materialNode(),
    cardNode("c1", "s2"),
    cardNode("c2", "s2"),
    cardNode("c3", "s2", "math/D8"),
    cardNode("c4", "s1"),
    cardNode("c5", "s3", "math/D8"),
  ];
  doc.xuegen.learning = "math/D8";
  doc.xuegen.lessons = {
    "math/D8": {
      course: "math",
      lesson: "D8",
      courseTitle: "离散数学",
      topic: "D8 主题",
      sections: [{ material: "m1", section: "s3", label: "§5.3" }],
      missing: [],
      at: NOW,
    },
  };
  doc.xuegen.free = {
    material: "m1",
    section: "s2",
    label: "§5.2 乙",
    at: NOW,
  };
  return doc;
}

function depsOf(doc: CanvasDoc, patches: CanvasPatch[], outlineData: SubjectOutline = outline()): LessonDeps {
  return {
    now: () => NOW,
    listCanvasIds: () => ["c1"],
    readCanvas: () => doc,
    createCanvas: () => {
      throw new Error("not used");
    },
    patchCanvas: (_id, patch) => {
      patches.push(patch);
    },
    addMaterial: async () => {
      throw new Error("not used");
    },
    backupCanvas: () => undefined,
    removeCanvas: () => undefined,
    readConceptPage: () => "",
    findShelfFile: () => null,
    readShelfPageOffset: () => undefined,
    newId: (prefix) => `${prefix}1`,
    loadOutline: async () => outlineData,
  };
}

describe("assignSection / unassignSection", () => {
  it("把 free 这一小节算进课次：卡写上课次键、free 清掉、learning 设好；别的小节和课次的卡不动", async () => {
    const doc = baseDoc();
    const patches: CanvasPatch[] = [];
    const result = await assignSection(
      { id: "c1", course: "math", lesson: "D9", today: "2026-12-22" },
      depsOf(doc, patches),
    );
    expect(result).toEqual({
      key: "math/D9",
      from: doc.xuegen.free,
    });
    expect(patches).toHaveLength(1);
    const applied = applyCanvasPatch(doc, patches[0]!, NOW);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const next = applied.doc;
    expect(next.xuegen.free).toBeUndefined();
    expect(next.xuegen.learning).toBe("math/D9");
    expect(next.xuegen.lessons?.["math/D9"]).toMatchObject({
      course: "math",
      lesson: "D9",
      courseTitle: "离散数学",
      topic: "D9 主题",
      sections: [
        { material: "m1", section: "s1", label: "§5.1" },
        { material: "m1", section: "s2", label: "§5.2 乙" },
      ],
    });
    const lessonOf = (id: string) => next.nodes.find((node) => node.id === id)?.xuegen.lesson;
    expect(lessonOf("c1")).toBe("math/D9");
    expect(lessonOf("c2")).toBe("math/D9");
    expect(lessonOf("c3")).toBe("math/D8");
    expect(lessonOf("c4")).toBeUndefined();
    expect(lessonOf("c5")).toBe("math/D8");
    expect(next.xuegen.lessons?.["math/D8"]).toEqual(doc.xuegen.lessons?.["math/D8"]);
  });

  it("这节课已经有这一小节时不重复加；没 free 时报这一小节已经不在了", async () => {
    const doc = baseDoc();
    const entry: CanvasLessonEntry = {
      course: "math",
      lesson: "D9",
      courseTitle: "离散数学",
      topic: "D9 主题",
      sections: [{ material: "m1", section: "s2", label: "§5.2 乙" }],
      missing: [],
      at: NOW,
    };
    doc.xuegen.lessons!["math/D9"] = entry;
    const patches: CanvasPatch[] = [];
    await assignSection(
      { id: "c1", course: "math", lesson: "D9", today: "2026-12-22" },
      depsOf(doc, patches),
    );
    expect(patches[0]?.lessons?.["math/D9"]?.sections).toEqual([
      { material: "m1", section: "s1", label: "§5.1" },
      { material: "m1", section: "s2", label: "§5.2 乙" },
    ]);

    const missing = baseDoc();
    delete missing.xuegen.free;
    await expect(
      assignSection(
        { id: "c1", course: "math", lesson: "D9", today: "2026-12-22" },
        depsOf(missing, []),
      ),
    ).rejects.toThrow("这一小节已经不在了");
  });

  it("unassignSection 一次写完：去掉这次写上的卡片课次，恢复 free、learning 和原来的课次", async () => {
    const doc = baseDoc();
    const from = doc.xuegen.free!;
    const previous = doc.xuegen.lessons!["math/D8"]!;
    const assigned = await assignSection(
      { id: "c1", course: "math", lesson: "D8", today: "2026-12-22" },
      depsOf(doc, []),
    );
    expect(assigned.key).toBe("math/D8");
    const assignedPatch: CanvasPatch = {
      lessons: {
        "math/D8": {
          ...previous,
          sections: [...previous.sections, { material: "m1", section: "s2", label: "§5.2 乙" }],
        },
      },
      learning: "math/D8",
      free: null,
      setNodes: [
        { id: "c1", xuegen: { lesson: "math/D8" } },
        { id: "c2", xuegen: { lesson: "math/D8" } },
      ],
    };
    const afterAssign = applyCanvasPatch(doc, assignedPatch, NOW);
    expect(afterAssign.ok).toBe(true);
    if (!afterAssign.ok) return;
    const fold = {
      id: "fold:1",
      type: "text" as const,
      x: 0,
      y: 0,
      width: 480,
      height: 148,
      text: "D8 学的 · 主题",
      xuegen: { kind: "fold" as const, lesson: "math/D8", open: false, at: NOW },
    };
    const withFold: CanvasDoc = {
      ...afterAssign.doc,
      nodes: [...afterAssign.doc.nodes, fold],
      edges: [
        ...afterAssign.doc.edges,
        { id: "edge-fold", fromNode: "c1", toNode: "fold:1", xuegen: { by: "user" as const } },
      ],
    };
    const patches: CanvasPatch[] = [];
    const undone = await unassignSection(
      {
        id: "c1",
        course: "math",
        lesson: "D8",
        from,
        learning: "math/D8",
        previous,
        cards: ["c1", "c2"],
      },
      depsOf(withFold, patches),
    );
    expect(undone.key).toBe("math/D8");
    expect(patches).toHaveLength(1);
    expect(patches[0]?.removeNodes).toEqual(["fold:1"]);
    const restored = applyCanvasPatch(withFold, patches[0]!, NOW);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.doc.xuegen.free).toEqual(from);
    expect(restored.doc.xuegen.learning).toBe("math/D8");
    expect(restored.doc.xuegen.lessons?.["math/D8"]).toEqual(previous);
    expect(restored.doc.nodes.find((node) => node.id === "c1")?.xuegen.lesson).toBeUndefined();
    expect(restored.doc.nodes.find((node) => node.id === "c2")?.xuegen.lesson).toBeUndefined();
    expect(restored.doc.nodes.find((node) => node.id === "c3")?.xuegen.lesson).toBe("math/D8");
    expect(restored.doc.nodes.find((node) => node.id === "c5")?.xuegen.lesson).toBe("math/D8");
    expect(restored.doc.nodes.some((node) => node.id === "fold:1")).toBe(false);
    expect(restored.doc.edges.some((edge) => edge.id === "edge-fold")).toBe(false);
  });
  it("换一种课次编号、一科两门课都写对课次键", async () => {
    const doc = baseDoc();
    const twoCourses = outline();
    twoCourses.courses = [
      {
        ...twoCourses.courses[0]!,
        slug: "first",
        title: "第一门",
        lessons: [{ id: "A1", date: "2026-12-20", plannedDate: "2026-12-20", done: false, content: "A1 主题" }],
      },
      {
        ...twoCourses.courses[0]!,
        slug: "second",
        title: "第二门",
        lessons: [{ id: "第 3 讲", date: "2026-12-22", plannedDate: "2026-12-22", done: false, content: "第 3 讲 主题" }],
      },
    ];
    const patches: CanvasPatch[] = [];
    const result = await assignSection(
      { id: "c1", course: "second", lesson: "第 3 讲", today: "2026-12-22" },
      depsOf(doc, patches, twoCourses),
    );
    expect(result).toEqual({ key: "second/第 3 讲", from: doc.xuegen.free });
    const applied = applyCanvasPatch(doc, patches[0]!, NOW);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.doc.xuegen.learning).toBe("second/第 3 讲");
    expect(applied.doc.xuegen.lessons?.["second/第 3 讲"]).toMatchObject({
      course: "second",
      lesson: "第 3 讲",
      courseTitle: "第二门",
      topic: "第 3 讲 主题",
    });
    expect(applied.doc.nodes.find((node) => node.id === "c1")?.xuegen.lesson).toBe("second/第 3 讲");
    expect(applied.doc.xuegen.lessons?.["math/D8"]?.lesson).toBe("D8");
  });
});
