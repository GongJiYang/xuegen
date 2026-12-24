import { describe, expect, it } from "vitest";
import { buildConceptNode, type ConceptXuegen } from "@shared/canvas-concept.js";
import { emptyCanvasDoc, type CanvasDoc, type CanvasDocNode } from "@shared/canvas-doc.js";
import {
  conceptBody,
  conceptDefinitionFromMarkdown,
  conceptLinksFromMarkdown,
  conceptMaterialInfo,
  conceptMaterialMap,
  conceptMetaText,
  conceptMetaTitle,
  conceptOf,
  conceptSessionFile,
  conceptToneMap,
  normalizeConceptPages,
  normalizeConceptTarget,
  relatedConcepts,
} from "./concept-view.js";
import type { SessionGroup } from "../board/session-list.js";

const NOW = "2026-12-22T09:00:00.000Z";

function concept(id: string, path: string, over: Partial<ConceptXuegen> = {}): CanvasDocNode {
  return buildConceptNode({
    id,
    x: 0,
    y: 0,
    path,
    title: over.title ?? id,
    summary: over.summary ?? "定义。",
    course: over.course ?? "demo",
    chapter: "chapter" in over ? over.chapter : "Ch1",
    section: "section" in over ? over.section : "§1.1",
    pages: "pages" in over ? over.pages : "pp.1–2",
    lesson: "lesson" in over ? over.lesson : "D1",
    lessonDate: "lessonDate" in over ? over.lessonDate : "2026-12-01",
    ...(over.material === undefined ? {} : { material: over.material }),
    ...(over.sections === undefined ? {} : { sections: over.sections }),
  });
}

function doc(nodes: CanvasDocNode[]): CanvasDoc {
  const base = emptyCanvasDoc({ title: "T", subject: null, now: NOW });
  return { ...base, nodes };
}

describe("concept metadata and page text", () => {
  it("builds meta from whatever exists: section · lesson · pages", () => {
    expect(conceptMetaText(conceptOf(concept("k", "wiki/knowledge/concepts/d/010.md"))!)).toBe(
      "§1.1 · D1 学的 · p.1–2",
    );
    const bare = concept("k", "wiki/knowledge/concepts/d/010.md", {
      section: null,
      lesson: null,
      pages: null,
    });
    expect(conceptMetaText(conceptOf(bare)!)).toBe("");
    const lessonOnly = concept("k", "wiki/knowledge/concepts/d/010.md", {
      section: null,
      pages: null,
      lesson: "D5",
    });
    expect(conceptMetaText(conceptOf(lessonOnly)!)).toBe("D5 学的");
    const longLesson = concept("k", "wiki/knowledge/concepts/d/010.md", {
      section: null,
      pages: null,
      lesson: "D5 排期日、实讲 D6、补 D7",
    });
    expect(conceptMetaText(conceptOf(longLesson)!)).toBe("D5 排期日、实讲 D… 学的");
    expect(conceptMetaTitle(conceptOf(longLesson)!)).toBe("D5 排期日、实讲 D6、补 D7 学的");
  });

  it("normalizes page labels", () => {
    expect(normalizeConceptPages("pp.10–12")).toBe("p.10–12");
    expect(normalizeConceptPages("p.235")).toBe("p.235");
    expect(normalizeConceptPages("235")).toBe("p.235");
    expect(normalizeConceptPages("")).toBeNull();
    expect(normalizeConceptPages(null)).toBeNull();
  });

  it("extracts the definition paragraph from the current page", () => {
    const md = [
      "# 甲",
      "",
      "## Definition",
      "",
      "**甲**是甲的定义。",
      "第二行。",
      "",
      "## How It Works",
      "",
      "- 步骤",
    ].join("\n");
    expect(conceptDefinitionFromMarkdown(md)).toBe("**甲**是甲的定义。\n第二行。");
    expect(conceptDefinitionFromMarkdown("## Definition\n\n")).toBe("");
  });

  it("strips frontmatter, title, Related Concepts and Sources for the body", () => {
    const md = [
      "---",
      "sources: []",
      "---",
      "# 甲",
      "## Definition",
      "定义。",
      "## Related Concepts",
      "- [[knowledge/concepts/d/020.md]]",
      "## Sources",
      "- 出处",
    ].join("\n");
    expect(conceptBody(md)).toBe("## Definition\n定义。");
  });

  it("drops leading source quote blocks with course links but keeps ordinary quotes", () => {
    const course = [
      "# 甲",
      "",
      "> 课程：[[courses/discrete-math-epp]] D1",
      "",
      "## Definition",
      "",
      "定义。",
    ].join("\n");
    expect(conceptBody(course)).toBe("## Definition\n\n定义。");
    const source = [
      "# 甲",
      "",
      "> 来源课程：[[courses/discrete-math-epp|离散数学]] D1",
      "",
      "## Definition",
      "",
      "定义。",
    ].join("\n");
    expect(conceptBody(source)).toBe("## Definition\n\n定义。");
    const ordinary = [
      "# 甲",
      "",
      "> 注意：这一段是重点。",
      "",
      "## Definition",
      "",
      "定义。",
    ].join("\n");
    expect(conceptBody(ordinary)).toBe("> 注意：这一段是重点。\n\n## Definition\n\n定义。");
    const mixed = [
      "# 甲",
      "",
      "> 课程：[[courses/discrete-math-epp]] D1",
      "> 这一整段还讲了很多别的内容，不只是来源。",
      "",
      "## Definition",
      "",
      "定义。",
    ].join("\n");
    expect(conceptBody(mixed)).toContain("> 课程：[[courses/discrete-math-epp]] D1");
  });

  it("recognizes concept nodes only when valid", () => {
    const valid = concept("k", "wiki/knowledge/concepts/d/010.md");
    expect(conceptOf(valid)?.title).toBe("k");
    expect(conceptOf({ ...valid, type: "text" })).toBeNull();
  });
});

describe("concept links and related concepts", () => {
  it("normalizes wikilink targets and extracts them in order without duplicates", () => {
    expect(normalizeConceptTarget("knowledge/concepts/d/020.md#x")).toBe(
      "wiki/knowledge/concepts/d/020.md",
    );
    expect(normalizeConceptTarget("/wiki/knowledge/concepts/d/020")).toBe(
      "wiki/knowledge/concepts/d/020.md",
    );
    const md =
      "见 [[knowledge/concepts/d/020|乙]] 和 [[wiki/knowledge/concepts/d/030.md]]，又见 [[knowledge/concepts/d/020]]。";
    expect(conceptLinksFromMarkdown(md)).toEqual([
      "wiki/knowledge/concepts/d/020.md",
      "wiki/knowledge/concepts/d/030.md",
    ]);
  });

  it("lists only linked concept cards on this canvas, in link order, without self", () => {
    const a = concept("a", "wiki/knowledge/concepts/d/010.md");
    const b = concept("b", "wiki/knowledge/concepts/d/020.md", { title: "乙" });
    const c = concept("c", "wiki/knowledge/concepts/d/030.md", { title: "丙" });
    const canvas = doc([a, b, c]);
    const links = [
      "wiki/knowledge/concepts/d/030.md",
      "wiki/knowledge/concepts/d/020.md",
      "wiki/knowledge/concepts/d/999.md",
      "wiki/knowledge/concepts/d/010.md",
    ];
    expect(relatedConcepts(canvas, "a", links)).toEqual([
      { id: "c", title: "丙" },
      { id: "b", title: "乙" },
    ]);
  });
});

describe("concept tones and material catalog", () => {
  it("rotates chapter tones in doc group order", () => {
    const canvas = doc([
      concept("a", "wiki/knowledge/concepts/d/010.md", { chapter: "Ch1" }),
      concept("b", "wiki/knowledge/concepts/d/020.md", { chapter: "Ch1" }),
      concept("c", "wiki/knowledge/concepts/d/030.md", { chapter: "Ch2" }),
      concept("d", "wiki/knowledge/concepts/d/040.md", { chapter: "Ch3" }),
      concept("e", "wiki/knowledge/concepts/d/050.md", { chapter: "Ch4" }),
      concept("f", "wiki/knowledge/concepts/d/060.md", { chapter: "Ch5" }),
    ]);
    const tones = conceptToneMap(canvas);
    expect(tones.get("a")).toBe(1);
    expect(tones.get("b")).toBe(1);
    expect(tones.get("c")).toBe(2);
    expect(tones.get("d")).toBe(3);
    expect(tones.get("e")).toBe(4);
    expect(tones.get("f")).toBe(1);
  });

  it("maps material sections to their first concept card and material node info", () => {
    const material: CanvasDocNode = {
      id: "m1",
      type: "text",
      x: 0,
      y: 0,
      width: 320,
      height: 240,
      xuegen: {
        kind: "material",
        format: "pdf",
        title: "书",
        file: "raw/books/book.pdf",
        pages: 100,
        status: "ready",
        sections: [{ id: "s1", level: 1, title: "Ch1", from: 1, to: 10 }],
      },
    };
    const a = concept("a", "wiki/knowledge/concepts/d/010.md", { material: "m1", sections: ["s1"] });
    const canvas = doc([material, a]);
    const sections = conceptMaterialMap(canvas);
    expect(sections.get("m1")?.get("s1")?.id).toBe("a");
    const info = conceptMaterialInfo(canvas);
    expect(info.get("a")).toEqual({ file: "raw/books/book.pdf", kind: "book" });
    const loose = concept("b", "wiki/knowledge/concepts/d/020.md");
    expect(conceptMaterialInfo(doc([material, loose])).get("b")).toEqual({ file: "raw/books/book.pdf", kind: "book" });
  });
});

describe("concept session lookup", () => {
  const groups: SessionGroup[] = [
    {
      date: "2026-11-14",
      label: "11-14",
      rows: [
        { file: "11-14-d2.md", time: "10:00", kind: "course", slug: "demo", tag: "演示", title: "D2 集合", question: null, count: 1, current: false },
        { file: "11-14-d3.md", time: "09:00", kind: "course", slug: "demo", tag: "演示", title: "D3 函数", question: null, count: 1, current: false },
        { file: "11-14-other.md", time: "08:00", kind: "course", slug: "other", tag: "别的", title: "D2 别的", question: null, count: 1, current: false },
      ],
    },
    {
      date: "2026-11-13",
      label: "11-13",
      rows: [
        { file: "11-13-d1.md", time: "10:00", kind: "course", slug: "demo", tag: "演示", title: "D1 逻辑", question: null, count: 1, current: false },
        { file: "11-13-d2-old.md", time: "09:00", kind: "course", slug: "demo", tag: "演示", title: "D2 旧的", question: null, count: 1, current: false },
      ],
    },
  ];

  it("matches by date first, uses lesson on the same day, and never falls back to lesson across dates", () => {
    const on = (over: Partial<ConceptXuegen>) =>
      concept("k", "wiki/knowledge/concepts/d/010.md", { course: "demo", ...over });
    expect(conceptSessionFile(on({ lesson: "D1", lessonDate: "2026-11-12" }), groups)).toBeNull();
    expect(conceptSessionFile(on({ lesson: "D2", lessonDate: "2026-11-14" }), groups)).toBe("11-14-d2.md");
    expect(conceptSessionFile(on({ lesson: "D3", lessonDate: "2026-11-14" }), groups)).toBe("11-14-d3.md");
    expect(conceptSessionFile(on({ lesson: "D1", lessonDate: "2026-11-13" }), groups)).toBe("11-13-d1.md");
  });

  it("falls back to the latest session that day when the lesson is still ambiguous", () => {
    const on = (over: Partial<ConceptXuegen>) =>
      concept("k", "wiki/knowledge/concepts/d/010.md", { course: "demo", ...over });
    expect(conceptSessionFile(on({ lesson: "D9", lessonDate: "2026-11-14" }), groups)).toBe("11-14-d2.md");
    expect(conceptSessionFile(on({ lesson: null, lessonDate: "2026-11-14" }), groups)).toBe("11-14-d2.md");
  });

  it("only matches by lesson when lessonDate is empty", () => {
    const on = (over: Partial<ConceptXuegen>) =>
      concept("k", "wiki/knowledge/concepts/d/010.md", { course: "demo", ...over });
    expect(conceptSessionFile(on({ lesson: "D2", lessonDate: null }), groups)).toBe("11-14-d2.md");
    expect(conceptSessionFile(on({ lesson: "D2", lessonDate: " " }), groups)).toBe("11-14-d2.md");
    expect(conceptSessionFile(on({ lesson: "D9", lessonDate: null }), groups)).toBeNull();
    expect(conceptSessionFile(on({ lesson: null, lessonDate: null }), groups)).toBeNull();
  });
});
