// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { SubjectStructure } from "../../shared/subject-structure.js";
import type { CanvasDoc, CanvasPatch } from "../../shared/canvas-doc.js";
import { applyCanvasPatch, emptyCanvasDoc } from "../../shared/canvas-doc.js";
import {
  COURSE_GROUP_GAP,
  groupHeight,
  groupWidth,
  layoutCourseCards,
} from "./layout.js";
import { attachMaterialSections } from "./material.js";
import { planSupplementCanvas } from "./plan.js";
import { fromCourse, fromCoursePreview, type CourseCanvasDeps } from "./run.js";
import {
  groupCourseCards,
  selectCourseCards,
  type CourseCard,
  type CourseGroup,
} from "./select.js";

const VAULT = "/vault";
const NOW = "2026-12-22T10:00:00.000Z";

function structure(): SubjectStructure {
  const p = (name: string) => `${VAULT}/wiki/knowledge/concepts/astronomy/${name}.md`;
  return {
    subject: { id: "astronomy", title: "天文学" },
    course: { slug: "orbits", title: "轨道力学", book: "stars" },
    today: null,
    chapters: [
      {
        label: "Ch2",
        title: "Gravity",
        titleZh: "引力",
        state: "todo",
        sections: [
          { label: "§2.1", title: "Fall", titleZh: null, state: "todo", lessons: [], plan: [], concepts: [p("010-fall")] },
          { label: "§2.2", title: "Orbit", titleZh: null, state: "todo", lessons: [], plan: [], concepts: [p("020-orbit")] },
        ],
      },
      {
        label: "Ch3",
        title: "Light",
        titleZh: null,
        state: "todo",
        sections: [
          { label: "§3.1", title: "Ray", titleZh: null, state: "todo", lessons: [], plan: [], concepts: [p("020-orbit"), p("030-ray")] },
        ],
      },
    ],
    concepts: {
      [p("010-fall")]: {
        title: "落体",
        definition: "所有物体同样下落。",
        pages: "pp.10–12",
        learned: { lesson: "D1", date: "2026-12-01" },
        terms: [],
        cards: 0,
        pending: [],
        deps: [],
      },
      [p("020-orbit")]: {
        title: "轨道",
        definition: "跨两章的总览。",
        pages: "pp.20–30",
        learned: { lesson: "D2", date: "2026-12-02" },
        terms: [],
        cards: 0,
        pending: [],
        deps: [],
      },
      [p("030-ray")]: {
        title: "光线",
        definition: "直线传播。",
        pages: "pp.40–41",
        learned: null,
        terms: [],
        cards: 0,
        pending: [],
        deps: [],
      },
      [p("040-stored")]: {
        title: "存库页",
        definition: "没有页码但存过库。",
        pages: null,
        learned: { lesson: "D3", date: "2026-12-03" },
        terms: [],
        cards: 0,
        pending: [],
        deps: [],
      },
      [p("050-linked")]: {
        title: "链到课的页",
        definition: "没有页码但有课程链接。",
        pages: null,
        learned: null,
        terms: [],
        cards: 0,
        pending: [],
        deps: [],
      },
      [p("060-other")]: {
        title: "别的来源",
        definition: "别的来源的旧页。",
        pages: null,
        learned: null,
        terms: [],
        cards: 0,
        pending: [],
        deps: [],
      },
      [p("070-prefix")]: {
        title: "别的课",
        definition: "链接到别的课。",
        pages: null,
        learned: null,
        terms: [],
        cards: 0,
        pending: [],
        deps: [],
      },
    },
  };
}

function pages(): Map<string, string> {
  return new Map([
    [`${VAULT}/wiki/knowledge/concepts/astronomy/050-linked.md`, "见 [[courses/orbits|轨道力学]]。"],
    [`${VAULT}/wiki/knowledge/concepts/astronomy/070-prefix.md`, "见 [[courses/orbits-extra|别的课]]。"],
  ]);
}

describe("selectCourseCards / groupCourseCards", () => {
  it("keeps pages matching the course book, stored by the course, or linking the course; groups overview first", () => {
    const data = structure();
    const selected = selectCourseCards({ structure: data, vault: VAULT, pageTexts: pages() });
    expect(selected.course).toEqual({ slug: "orbits", title: "轨道力学", book: "stars" });
    expect(selected.cards.map((card) => card.title).sort()).toEqual(
      ["光线", "存库页", "链到课的页", "落体", "轨道"].sort(),
    );
    const groups = groupCourseCards(selected.cards, data, VAULT);
    expect(groups.map((group) => group.heading)).toEqual(["总览", "Ch2 · 引力", "Ch3 · Light"]);
    expect(groups[0]?.cards.map((card) => card.title).sort()).toEqual(["存库页", "链到课的页", "轨道"].sort());
    expect(groups[1]?.cards.map((card) => card.title)).toEqual(["落体"]);
    expect(groups[2]?.cards.map((card) => card.title)).toEqual(["光线"]);
    const fall = selected.cards.find((card) => card.title === "落体");
    expect(fall).toMatchObject({ chapter: "Ch2", section: "§2.1", pages: "pp.10–12", lesson: "D1", lessonDate: "2026-12-01" });
    const orbit = selected.cards.find((card) => card.title === "轨道");
    expect(orbit).toMatchObject({ chapter: null, section: null });
  });

  it("uses storedPaths when given so a record from another course does not count", () => {
    const data = structure();
    const stored = new Set([`${VAULT}/wiki/knowledge/concepts/astronomy/040-stored.md`]);
    const selected = selectCourseCards({ structure: data, vault: VAULT, pageTexts: pages(), storedPaths: stored });
    const titles = selected.cards.map((card) => card.title).sort();
    expect(titles).toEqual(["光线", "存库页", "链到课的页", "落体", "轨道"].sort());
    expect(titles).not.toContain("别的来源");
  });

  it("works without a book course via fallback course info", () => {
    const data = { ...structure(), course: null, chapters: [] };
    const selected = selectCourseCards({
      structure: data,
      vault: VAULT,
      pageTexts: pages(),
      fallbackCourse: { slug: "orbits", title: "轨道力学", book: null },
    });
    expect(selected.course?.slug).toBe("orbits");
    expect(selected.cards.map((card) => card.title).sort()).toEqual(
      ["存库页", "落体", "轨道", "链到课的页"].sort(),
    );
  });
});

describe("attachMaterialSections", () => {
  it("matches by section number first, then by page range", () => {
    const selected = selectCourseCards({ structure: structure(), vault: VAULT, pageTexts: pages() });
    const sections = [
      { id: "s1", level: 1 as const, title: "2.1 Fall", from: 1, to: 20 },
      { id: "s2", level: 1 as const, title: "§2.2 Orbit", from: 21, to: 30 },
      { id: "s3", level: 1 as const, title: "Light", from: 40, to: 50 },
    ];
    const attached = attachMaterialSections(selected.cards, "m1", sections, 0);
    expect(attached.find((card) => card.title === "落体")).toMatchObject({ material: "m1", sections: ["s1"] });
    expect(attached.find((card) => card.title === "轨道")).toMatchObject({ material: "m1", sections: ["s2"] });
    expect(attached.find((card) => card.title === "光线")).toMatchObject({ material: "m1", sections: ["s3"] });
  });

  it("matches §1.6 in a real-shape 169-section catalog", () => {
    const catalog = Array.from({ length: 169 }, (_, index) => {
      const n = index + 1;
      const title =
        n === 6
          ? "1 Introduction to Programming Concepts"
          : n === 12
            ? "1.6 Correctness"
            : n === 13
              ? "1.7 Complexity"
              : `Section ${n}`;
      return {
        id: `s${n}`,
        level: (n === 6 ? 1 : n >= 7 && n <= 24 ? 2 : 1) as 1 | 2 | 3,
        title,
        from: n,
        to: n,
      };
    });
    const card: CourseCard = {
      path: "wiki/knowledge/concepts/programming-paradigms/060.md",
      title: "CTM：语义、规格与程序正确性",
      summary: "定义",
      course: "ctm",
      chapter: "Ch1",
      section: "§1.6",
      pages: "pp.9–10",
      lesson: "D1",
      lessonDate: "2026-11-12",
      sectionLabels: ["§1.6", "§1.7"],
    };
    const attached = attachMaterialSections([card], "m1", catalog, 0);
    expect(attached[0]).toMatchObject({ material: "m1", sections: ["s12", "s13"] });
  });
});

describe("layoutCourseCards", () => {
  it("places material on the left, groups with gap 160, columns gap 96, cards gap 48, max 4 per column, no overlap", () => {
    const selected = selectCourseCards({ structure: structure(), vault: VAULT, pageTexts: pages() });
    const extra = Array.from({ length: 5 }, (_, index) => ({
      ...selected.cards[0]!,
      path: `wiki/knowledge/concepts/astronomy/1${index}-extra.md`,
      title: `额外${index}`,
      chapter: "Ch3",
      section: "§3.1",
    }));
    const cards = selected.cards.map((card) => (card.title === "光线" ? { ...card, chapter: "Ch3", section: "§3.1" } : card));
    const groups = groupCourseCards([...cards, ...extra], structure(), VAULT);
    let counter = 0;
    const layout = layoutCourseCards({
      groups,
      material: { x: 0, y: 0, width: 320, height: 200 },
      newId: (prefix) => `${prefix}${++counter}`,
    });
    const headings = layout.nodes.filter((node) => node.xuegen.kind === "note");
    const conceptNodes = layout.nodes.filter((node) => node.xuegen.kind === "concept");
    expect(headings[0]).toMatchObject({ text: "总览", width: 480, xuegen: { kind: "note", shape: "pill" } });
    expect(headings[0]?.x).toBe(320 + 160);
    expect(conceptNodes.every((node) => node.width === 480 && node.height === 260)).toBe(true);
    const ch3 = headings.find((node) => node.text === "Ch3 · Light");
    const ch3Cards = conceptNodes
      .filter((node) => node.xuegen.chapter === "Ch3")
      .sort((a, b) => a.x - b.x || a.y - b.y);
    expect(ch3Cards).toHaveLength(6);
    expect(ch3Cards[0]?.x).toBe(ch3?.x);
    expect(ch3Cards[1]?.y).toBe((ch3Cards[0]?.y ?? 0) + 308);
    expect(ch3Cards[4]?.x).toBe((ch3Cards[0]?.x ?? 0) + 480 + 96);
    expect(ch3Cards[4]?.y).toBe(ch3Cards[0]?.y);
    const ch2 = headings.find((node) => node.text === "Ch2 · 引力");
    expect(ch3?.x).toBe((ch2?.x ?? 0) + 480 + 160);
    const all = layout.nodes;
    for (let i = 0; i < all.length; i += 1) {
      for (let j = i + 1; j < all.length; j += 1) {
        const a = all[i]!;
        const b = all[j]!;
        const overlap =
          a.x < b.x + b.width && a.x + a.width > b.x &&
          a.y < b.y + b.height && a.y + a.height > b.y;
        expect(overlap, `${a.id} vs ${b.id}`).toBe(false);
      }
    }
    const flow = layout.edges.filter((edge) => edge.xuegen.by === "flow");
    expect(flow).toHaveLength(2 + 0 + 5);
    const ch2Id = conceptNodes.find((node) => node.xuegen.chapter === "Ch2")?.id;
    const ch3Id = conceptNodes.find((node) => node.xuegen.chapter === "Ch3")?.id;
    expect(flow.some((edge) => edge.fromNode === ch2Id && edge.toNode === ch3Id)).toBe(false);
  });

  function makeGroups(counts: readonly number[]): CourseGroup[] {
    let counter = 0;
    return counts.map((count, groupIndex) => {
      const chapter = `Ch${groupIndex + 1}`;
      const cards: CourseCard[] = Array.from({ length: count }, () => {
        counter += 1;
        return {
          path: `wiki/knowledge/concepts/astronomy/${String(counter).padStart(3, "0")}.md`,
          title: `卡${counter}`,
          summary: "定义",
          course: "orbits",
          chapter,
          section: "§1.1",
          pages: null,
          lesson: null,
          lessonDate: null,
          sectionLabels: [],
        };
      });
      return { key: `g${groupIndex}`, heading: `组 ${groupIndex + 1}`, chapter, cards };
    });
  }

  function aspectOf(
    nodes: readonly { x: number; y: number; width: number; height: number }[],
    material: { x?: number; y?: number; width: number; height: number } | null,
  ): number {
    const rects = [
      ...nodes.map((node) => ({ x: node.x, y: node.y, w: node.width, h: node.height })),
      ...(material === null
        ? []
        : [{ x: material.x ?? 0, y: material.y ?? 0, w: material.width, h: material.height }]),
    ];
    const minX = Math.min(...rects.map((rect) => rect.x));
    const minY = Math.min(...rects.map((rect) => rect.y));
    const maxX = Math.max(...rects.map((rect) => rect.x + rect.w));
    const maxY = Math.max(...rects.map((rect) => rect.y + rect.h));
    return (maxX - minX) / (maxY - minY);
  }

  function oldAspect(groups: readonly CourseGroup[], material: { width: number; height: number } | null): number {
    const left = material === null ? 0 : material.width + COURSE_GROUP_GAP;
    const width =
      left +
      groups.reduce((sum, group) => sum + groupWidth(group.cards.length), 0) +
      Math.max(0, groups.length - 1) * COURSE_GROUP_GAP;
    const height = Math.max(
      material?.height ?? 0,
      ...groups.map((group) => groupHeight(group.cards.length)),
    );
    return width / height;
  }

  function layoutOf(groups: readonly CourseGroup[], material: { x: number; y: number; width: number; height: number } | null) {
    let counter = 0;
    return layoutCourseCards({
      groups,
      material,
      newId: (prefix) => `${prefix}${++counter}`,
    });
  }

  it.each([
    { name: "19 张 6 组", counts: [3, 3, 3, 3, 3, 4], strict: true },
    { name: "16 张 5 组", counts: [3, 3, 3, 3, 4], strict: true },
    { name: "1 组", counts: [5], strict: false },
    { name: "60 组", counts: Array.from({ length: 60 }, () => 1), strict: true },
  ])("wraps $name with no overlap and an aspect closer to 1.6", ({ counts, strict }) => {
    const groups = makeGroups(counts);
    const material = { x: 0, y: 0, width: 320, height: 200 };
    const layout = layoutOf(groups, material);
    const rects = [
      ...layout.nodes.map((node) => ({ x: node.x, y: node.y, width: node.width, height: node.height })),
      material,
    ];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i]!;
        const b = rects[j]!;
        const overlap =
          a.x < b.x + b.width &&
          a.x + a.width > b.x &&
          a.y < b.y + b.height &&
          a.y + a.height > b.y;
        expect(overlap, `${i} vs ${j}`).toBe(false);
      }
    }
    const ratio = aspectOf(layout.nodes, material);
    const oldRatio = oldAspect(groups, material);
    const newDiff = Math.abs(ratio - 1.6);
    const oldDiff = Math.abs(oldRatio - 1.6);
    if (strict) expect(newDiff).toBeLessThan(oldDiff);
    else expect(newDiff).toBeLessThanOrEqual(oldDiff + 1e-9);
    const headings = layout.nodes.filter((node) => node.xuegen.kind === "note");
    const rowTops = [...new Set(headings.map((node) => node.y))].sort((a, b) => a - b);
    const rowGroups = rowTops.map((top) => headings.filter((node) => node.y === top));
    for (let index = 0; index < rowGroups.length - 1; index += 1) {
      const row = rowGroups[index]!;
      let rowBottom = 0;
      for (const heading of row) {
        const groupIndex = Number(heading.text?.replace("组 ", "")) - 1;
        const chapter = `Ch${groupIndex + 1}`;
        const bottom = Math.max(
          heading.y + heading.height,
          ...layout.nodes
            .filter((node) => node.xuegen.kind === "concept" && node.xuegen.chapter === chapter)
            .map((node) => node.y + node.height),
        );
        rowBottom = Math.max(rowBottom, bottom);
      }
      expect(rowTops[index + 1]).toBe(rowBottom + COURSE_GROUP_GAP);
    }
  });
});

function fakeDoc(): CanvasDoc {
  return emptyCanvasDoc({ title: "轨道力学", subject: "astronomy", now: NOW });
}

function fakeDeps(initial: CanvasDoc[] = []): {
  deps: CourseCanvasDeps;
  docs: Map<string, CanvasDoc>;
  patches: CanvasPatch[];
  backups: string[];
  removed: string[];
} {
  const docs = new Map(initial.map((doc, index) => [`2026-12-22-0${index + 1}`, doc]));
  const patches: CanvasPatch[] = [];
  const backups: string[] = [];
  const removed: string[] = [];
  let counter = 0;
  const deps: CourseCanvasDeps = {
    now: () => NOW,
    listCanvasIds: () => [...docs.keys()],
    readCanvas: (id) => {
      const doc = docs.get(id);
      if (doc === undefined) throw new Error("missing");
      return doc;
    },
    createCanvas: (input) => {
      const id = `2026-12-22-${String(docs.size + 1).padStart(2, "0")}`;
      const doc = emptyCanvasDoc({ title: input.title, subject: input.subject, now: input.now });
      docs.set(id, doc);
      return { id, doc };
    },
    patchCanvas: (id, patch, at) => {
      patches.push(patch);
      const doc = docs.get(id);
      if (doc === undefined) throw new Error("missing");
      const result = applyCanvasPatch(doc, patch, at);
      if (!result.ok) throw new Error(result.reason);
      docs.set(id, result.doc);
    },
    addMaterial: async (input) => {
      const doc = docs.get(input.id);
      if (doc === undefined) throw new Error("missing");
      const nodeId = "m1";
      const patch: CanvasPatch = {
        addNodes: [
          {
            id: nodeId,
            type: "text",
            x: input.x,
            y: input.y,
            width: 320,
            height: 300,
            text: "# Stars",
            xuegen: {
              kind: "material",
              format: "md",
              title: "Stars",
              file: "raw/books/stars.md",
              shelf: input.source.shelf,
              status: "ready",
              sections: [
                { id: "s1", level: 1, title: "2.1 Fall", from: 1, to: 20 },
                { id: "s2", level: 1, title: "§2.2 Orbit", from: 21, to: 30 },
                { id: "s3", level: 1, title: "3.1 Ray", from: 40, to: 50 },
              ],
            },
          },
        ],
      };
      const result = applyCanvasPatch(doc, patch, NOW);
      if (!result.ok) throw new Error(result.reason);
      docs.set(input.id, result.doc);
      return { nodeId, status: "ready", reused: false };
    },
    backupCanvas: (id) => backups.push(id),
    removeCanvas: (id) => {
      removed.push(id);
      docs.delete(id);
    },
    readConceptPage: (path) => pages().get(`${VAULT}/${path}`) ?? "",
    findShelfFile: () => "raw/books/stars.md",
    readShelfPageOffset: () => 0,
    newId: (prefix) => `${prefix}${++counter}`,
  };
  return { deps, docs, patches, backups, removed };
}

describe("fromCourse / fromCoursePreview", () => {
  it("creates a new canvas with material card, concept cards, flow edges, placed and backup not used", async () => {
    const fake = fakeDeps();
    const result = await fromCourse(
      { structure: structure(), subject: "astronomy", today: "2026-12-22", vault: VAULT },
      fake.deps,
    );
    expect(result).toEqual({ canvasId: "2026-12-22-01", title: "轨道力学", created: true, added: 5, total: 5 });
    expect(fake.backups).toEqual([]);
    const doc = fake.docs.get("2026-12-22-01");
    expect(doc?.xuegen.subject).toBe("astronomy");
    expect(doc?.xuegen.placed?.sort()).toEqual(
      [
        "wiki/knowledge/concepts/astronomy/010-fall.md",
        "wiki/knowledge/concepts/astronomy/020-orbit.md",
        "wiki/knowledge/concepts/astronomy/030-ray.md",
        "wiki/knowledge/concepts/astronomy/040-stored.md",
        "wiki/knowledge/concepts/astronomy/050-linked.md",
      ].sort(),
    );
    const concepts = doc?.nodes.filter((node) => node.xuegen.kind === "concept") ?? [];
    expect(concepts).toHaveLength(5);
    expect(concepts.find((node) => node.xuegen.title === "落体")?.xuegen).toMatchObject({
      material: "m1",
      sections: ["s1"],
    });
    expect(doc?.nodes.some((node) => node.xuegen.kind === "material")).toBe(true);
    expect(doc?.edges.every((edge) => edge.xuegen.by === "flow")).toBe(true);
  });

  it("passes the book page_offset into section matching", async () => {
    const data: SubjectStructure = {
      subject: { id: "astronomy", title: "天文学" },
      course: { slug: "orbits", title: "轨道力学", book: "stars" },
      today: null,
      chapters: [],
      concepts: {
        [`${VAULT}/wiki/knowledge/concepts/astronomy/900-collection.md`]: {
          title: "前三章背诵合集",
          definition: "合集定义。",
          pages: "pp.1–159",
          learned: { lesson: "D1", date: "2026-12-01" },
          terms: [],
          cards: 0,
          pending: [],
          deps: [],
        },
      },
    };
    const fake = fakeDeps();
    fake.deps.readShelfPageOffset = () => 23;
    fake.deps.addMaterial = async (input) => {
      const doc = fake.docs.get(input.id);
      if (doc === undefined) throw new Error("missing");
      const result = applyCanvasPatch(
        doc,
        {
          addNodes: [
            {
              id: "m1",
              type: "text",
              x: input.x,
              y: input.y,
              width: 320,
              height: 300,
              text: "# Stars",
              xuegen: {
                kind: "material",
                format: "pdf",
                title: "Stars",
                file: "raw/books/stars.pdf",
                shelf: input.source.shelf,
                status: "ready",
                sections: [
                  { id: "title", level: 1, title: "Title Page", from: 1, to: 1 },
                  { id: "contents", level: 1, title: "Contents", from: 5, to: 12 },
                  { id: "preface", level: 1, title: "Preface", from: 13, to: 23 },
                  { id: "s11", level: 2, title: "§1.1 Logic", from: 24, to: 36 },
                  { id: "s34", level: 2, title: "§3.4 Relations", from: 169, to: 182 },
                  { id: "s41", level: 2, title: "§4.1 Graphs", from: 183, to: 199 },
                ],
              },
            },
          ],
        },
        NOW,
      );
      if (!result.ok) throw new Error(result.reason);
      fake.docs.set(input.id, result.doc);
      return { nodeId: "m1", status: "ready", reused: false };
    };
    const result = await fromCourse(
      { structure: data, subject: "astronomy", today: "2026-12-22", vault: VAULT },
      fake.deps,
    );
    const doc = fake.docs.get(result.canvasId)!;
    const conceptNode = doc.nodes.find((node) => node.xuegen.kind === "concept");
    expect(conceptNode?.xuegen).toMatchObject({ material: "m1", sections: ["s11", "s34"] });
  });

  it("preview reports course, no canvas, total and missing", async () => {
    const fake = fakeDeps();
    const preview = await fromCoursePreview(
      { structure: structure(), subject: "astronomy", today: "2026-12-22", vault: VAULT },
      fake.deps,
    );
    expect(preview).toEqual({ course: "orbits", canvasId: null, total: 5, missing: 5 });
  });

  it("supplements only missing pages, keeps user changes, skips deleted cards via placed, and backs up", async () => {
    const fake = fakeDeps();
    await fromCourse(
      { structure: structure(), subject: "astronomy", today: "2026-12-22", vault: VAULT },
      fake.deps,
    );
    const id = "2026-12-22-01";
    const doc = fake.docs.get(id)!;
    const fall = doc.nodes.find((node) => node.xuegen.title === "落体")!;
    const patched = applyCanvasPatch(
      doc,
      {
        setNodes: [{ id: fall.id, x: 999, y: 888, color: "4" }],
        removeNodes: [doc.nodes.find((node) => node.xuegen.title === "存库页")!.id],
        removeEdges: [doc.edges[0]!.id],
      },
      NOW,
    );
    if (!patched.ok) throw new Error("patch failed");
    fake.docs.set(id, patched.doc);
    const data = structure();
    const extraPath = `${VAULT}/wiki/knowledge/concepts/astronomy/080-new.md`;
    data.concepts[extraPath] = {
      title: "新页",
      definition: "新学的。",
      pages: "pp.13–14",
      learned: { lesson: "D4", date: "2026-12-04" },
      terms: [],
      cards: 0,
      pending: [],
      deps: [],
    };
    data.chapters[0]!.sections[0]!.concepts.push(extraPath);
    const preview = await fromCoursePreview(
      { structure: data, subject: "astronomy", today: "2026-12-22", vault: VAULT },
      fake.deps,
    );
    expect(preview).toEqual({ course: "orbits", canvasId: id, total: 6, missing: 1 });
    const result = await fromCourse(
      { structure: data, subject: "astronomy", today: "2026-12-22", vault: VAULT },
      fake.deps,
    );
    expect(result).toEqual({ canvasId: id, title: "轨道力学", created: false, added: 1, total: 6 });
    expect(fake.backups).toEqual([id]);
    const after = fake.docs.get(id)!;
    expect(after.nodes.find((node) => node.id === fall.id)).toMatchObject({ x: 999, y: 888, color: "4" });
    expect(after.nodes.some((node) => node.xuegen.title === "存库页")).toBe(false);
    expect(after.nodes.some((node) => node.xuegen.title === "新页")).toBe(true);
    const newEdges = after.edges.filter((edge) => edge.xuegen.by === "flow");
    expect(newEdges.length).toBeGreaterThanOrEqual(1);
    const second = await fromCourse(
      { structure: data, subject: "astronomy", today: "2026-12-22", vault: VAULT },
      fake.deps,
    );
    expect(second.added).toBe(0);
    expect(fake.backups).toEqual([id]);
  });

  it("skips material when adding it fails, still creates cards", async () => {
    const fake = fakeDeps();
    fake.deps.addMaterial = async () => {
      throw new Error("读不出");
    };
    const result = await fromCourse(
      { structure: structure(), subject: "astronomy", today: "2026-12-22", vault: VAULT },
      fake.deps,
    );
    expect(result.created).toBe(true);
    expect(result.added).toBe(5);
    const doc = fake.docs.get(result.canvasId)!;
    expect(doc.nodes.some((node) => node.xuegen.kind === "material")).toBe(false);
    expect(doc.nodes.filter((node) => node.xuegen.kind === "concept")).toHaveLength(5);
  });

  it("removes a newly created canvas if a later step fails", async () => {
    const fake = fakeDeps();
    fake.deps.patchCanvas = () => {
      throw new Error("写坏了");
    };
    await expect(
      fromCourse(
        { structure: structure(), subject: "astronomy", today: "2026-12-22", vault: VAULT },
        fake.deps,
      ),
    ).rejects.toThrow("写坏了");
    expect(fake.removed).toEqual(["2026-12-22-01"]);
    expect(fake.docs.size).toBe(0);
  });

  it("picks the canvas with the most concept cards when several belong to the course", async () => {
    const first = fakeDoc();
    const second = fakeDoc();
    const card = {
      id: "k1",
      type: "file" as const,
      file: "wiki/knowledge/concepts/astronomy/010-fall.md",
      x: 0,
      y: 0,
      width: 480,
      height: 200,
      xuegen: {
        kind: "concept" as const,
        path: "wiki/knowledge/concepts/astronomy/010-fall.md",
        title: "落体",
        summary: "",
        course: "orbits",
        chapter: "Ch2",
        section: "§2.1",
        pages: "pp.10–12",
        lesson: null,
        lessonDate: null,
      },
    };
    first.nodes = [card];
    second.nodes = [
      card,
      { ...card, id: "k2", file: "wiki/knowledge/concepts/astronomy/030-ray.md", xuegen: { ...card.xuegen, path: "wiki/knowledge/concepts/astronomy/030-ray.md" } },
    ];
    const fake = fakeDeps([first, second]);
    const preview = await fromCoursePreview(
      { structure: structure(), subject: "astronomy", today: "2026-12-22", vault: VAULT },
      fake.deps,
    );
    expect(preview.canvasId).toBe("2026-12-22-02");
  });

  it("planSupplementCanvas adds a new group on the far right when the chapter has no group", () => {
    const doc = fakeDoc();
    doc.nodes = [
      {
        id: "k1",
        type: "file",
        file: "wiki/knowledge/concepts/astronomy/010-fall.md",
        x: 480,
        y: 128,
        width: 480,
        height: 200,
        xuegen: {
          kind: "concept",
          path: "wiki/knowledge/concepts/astronomy/010-fall.md",
          title: "落体",
          summary: "",
          course: "orbits",
          chapter: "Ch2",
          section: "§2.1",
          pages: "pp.10–12",
          lesson: null,
          lessonDate: null,
        },
      },
    ];
    const groups = groupCourseCards(
      selectCourseCards({ structure: structure(), vault: VAULT, pageTexts: pages() }).cards,
      structure(),
      VAULT,
    );
    const plan = planSupplementCanvas({ doc, groups, course: "orbits", newId: (() => { let n = 0; return (p: string) => `${p}${++n}`; })() });
    const newNodes = plan.addNodes;
    expect(newNodes.some((node) => node.xuegen.kind === "note" && node.text === "总览")).toBe(true);
    expect(newNodes.every((node) => node.x >= 480 + 480 + 160)).toBe(true);
  });
});
