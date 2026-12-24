import { describe, expect, it } from "vitest";
import {
  CONCEPT_HEIGHT,
  CONCEPT_WIDTH,
  buildConceptNode,
  conceptBodyFromMarkdown,
  isCardKind,
  isCardNode,
  isConceptPath,
  isConceptXuegen,
  parsePagesLabel,
  type ConceptXuegen,
} from "./canvas-concept.js";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  parseCanvasDoc,
  serializeCanvasDoc,
  type CanvasDoc,
  type CanvasDocNode,
} from "./canvas-doc.js";
import { isDataRequest } from "./data-protocol.js";

const NOW = "2026-12-22T09:00:00.000Z";

function conceptXuegen(overrides: Partial<ConceptXuegen> = {}): ConceptXuegen {
  return {
    kind: "concept",
    path: "wiki/knowledge/concepts/demo/010-alpha.md",
    title: "甲概念",
    summary: "甲的一句话定义。",
    course: "demo-course",
    chapter: "Ch4",
    section: "§4.1",
    pages: "pp.1–2",
    lesson: "D2",
    lessonDate: "2026-12-01",
    material: "m1",
    sections: ["s1"],
    ...overrides,
  };
}

function conceptNode(overrides: Partial<ConceptXuegen> = {}): CanvasDocNode {
  const xuegen = conceptXuegen(overrides);
  return {
    id: "k1",
    type: "file",
    file: xuegen.path,
    x: 10,
    y: 20,
    width: CONCEPT_WIDTH,
    height: CONCEPT_HEIGHT,
    xuegen,
  };
}

describe("concept path and xuegen guard", () => {
  it("accepts only markdown pages under wiki/knowledge/concepts without ..", () => {
    expect(isConceptPath("wiki/knowledge/concepts/demo/010-alpha.md")).toBe(true);
    expect(isConceptPath("wiki/knowledge/concepts/demo/topic/010-alpha.md")).toBe(true);
    for (const bad of [
      "wiki/knowledge/concepts/demo/010-alpha.txt",
      "wiki/knowledge/concepts/demo/../x.md",
      "wiki/knowledge/concepts/demo/./x.md",
      "/wiki/knowledge/concepts/demo/x.md",
      "raw/a.md",
      "wiki/knowledge/concepts/.md",
      "wiki/knowledge/concepts/",
      "wiki\\knowledge\\concepts\\demo\\x.md",
      1,
      null,
    ]) {
      expect(isConceptPath(bad), String(bad)).toBe(false);
    }
  });

  it("validates concept xuegen fields", () => {
    expect(isConceptXuegen(conceptXuegen())).toBe(true);
    expect(isConceptXuegen(conceptXuegen({ open: true }))).toBe(true);
    expect(isConceptXuegen(conceptXuegen({ summary: "字".repeat(200) }))).toBe(true);
    expect(isConceptXuegen(conceptXuegen({ summary: "字".repeat(201) }))).toBe(false);
    expect(isConceptXuegen(conceptXuegen({ open: "yes" as unknown as boolean }))).toBe(false);
    expect(isConceptXuegen(conceptXuegen({ chapter: 1 as unknown as string }))).toBe(false);
    expect(isConceptXuegen(conceptXuegen({ path: "raw/a.md" }))).toBe(false);
    expect(isConceptXuegen({ ...conceptXuegen(), kind: "note" })).toBe(false);
  });

  it("recognizes card-like kinds including concept", () => {
    expect(isCardKind("card")).toBe(true);
    expect(isCardKind("answer")).toBe(true);
    expect(isCardKind("concept")).toBe(true);
    expect(isCardKind("note")).toBe(false);
    expect(isCardNode(conceptNode())).toBe(true);
    expect(isCardNode({ ...conceptNode(), type: "text" })).toBe(false);
  });

  it("builds a file node with width 480 and collapsed height 260", () => {
    const node = buildConceptNode({
      id: "k1",
      x: 12.6,
      y: -3.2,
      path: "wiki/knowledge/concepts/demo/010-alpha.md",
      title: "甲概念",
      summary: "定义",
      course: "demo-course",
      chapter: "Ch4",
      section: "§4.1",
      pages: "pp.1–2",
      lesson: "D2",
      lessonDate: "2026-12-01",
    });
    expect(node).toMatchObject({
      id: "k1",
      type: "file",
      file: "wiki/knowledge/concepts/demo/010-alpha.md",
      x: 13,
      y: -3,
      width: 480,
      height: 260,
    });
    expect(node.xuegen).toMatchObject({ kind: "concept" });
    expect("open" in node.xuegen).toBe(false);
  });
});

describe("canvas doc concept and placed", () => {
  it("parses and serializes concept nodes and xuegen.placed", () => {
    const doc = emptyCanvasDoc({ title: "T", subject: "demo", now: NOW });
    doc.nodes = [conceptNode({ open: true })];
    doc.xuegen.placed = ["wiki/knowledge/concepts/demo/010-alpha.md"];
    const text = serializeCanvasDoc(doc);
    expect(text).toContain('"placed"');
    const parsed = parseCanvasDoc(text);
    expect(parsed).toEqual({ ok: true, doc });
  });

  it("patches concept open, position, color and height and adds placed pages", () => {
    const doc: CanvasDoc = {
      ...emptyCanvasDoc({ title: "T", subject: null, now: NOW }),
      nodes: [conceptNode()],
      xuegen: {
        ...emptyCanvasDoc({ title: "T", subject: null, now: NOW }).xuegen,
        placed: ["a.md"],
      },
    };
    const result = applyCanvasPatch(
      doc,
      {
        setNodes: [
          { id: "k1", x: 100, y: 200, color: "3", height: 520, xuegen: { open: true } },
        ],
        placed: ["a.md", "b.md"],
      },
      "2026-12-22T10:00:00.000Z",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const node = result.doc.nodes[0];
    expect(node).toMatchObject({ x: 100, y: 200, color: "3", height: 520 });
    expect(node?.xuegen.open).toBe(true);
    expect(result.doc.xuegen.placed).toEqual(["a.md", "b.md"]);
    expect(serializeCanvasDoc(result.doc)).toContain('"open": true');
  });

  it("guards accept valid concept nodes and patches, reject bad paths and placed", () => {
    const validNode = conceptNode();
    expect(
      isDataRequest({
        kind: "canvas.patch",
        id: "demo",
        patch: { addNodes: [validNode], placed: ["wiki/knowledge/concepts/demo/010-alpha.md"] },
      }),
    ).toBe(true);
    expect(
      isDataRequest({
        kind: "canvas.patch",
        id: "demo",
        patch: { setNodes: [{ id: "k1", xuegen: { open: false } }] },
      }),
    ).toBe(true);
    expect(
      isDataRequest({
        kind: "canvas.patch",
        id: "demo",
        patch: { addNodes: [{ ...validNode, file: "raw/a.md", xuegen: { ...validNode.xuegen, path: "raw/a.md" } }] },
      }),
    ).toBe(false);
    expect(
      isDataRequest({ kind: "canvas.patch", id: "demo", patch: { placed: ["../x.md"] } }),
    ).toBe(false);
    expect(
      isDataRequest({ kind: "canvas.patch", id: "demo", patch: { placed: [1] } }),
    ).toBe(false);
  });

  it("accepts fromCourse requests and rejects bad subjects or dates", () => {
    expect(isDataRequest({ kind: "canvas.fromCourse", subject: "demo", today: "2026-12-22" })).toBe(true);
    expect(isDataRequest({ kind: "canvas.fromCoursePreview", subject: "demo", today: "2026-12-22" })).toBe(true);
    expect(isDataRequest({ kind: "canvas.fromCourse", subject: "Bad_ID", today: "2026-12-22" })).toBe(false);
    expect(isDataRequest({ kind: "canvas.fromCourse", subject: "demo", today: "2026-13-01" })).toBe(false);
    expect(isDataRequest({ kind: "canvas.fromCourse", subject: "demo", today: "2026-12-22", extra: 1 })).toBe(false);
  });
});

describe("concept helpers", () => {
  it("strips frontmatter, H1, Sources and Related Concepts and caps at 6000 chars", () => {
    const text = [
      "---",
      "sources: []",
      "---",
      "",
      "# 标题",
      "",
      "## Definition",
      "",
      "定义正文。",
      "",
      "## Related Concepts",
      "",
      "- [[other]]",
      "",
      "## Sources",
      "",
      "- 出处",
    ].join("\n");
    expect(conceptBodyFromMarkdown(text)).toBe("## Definition\n\n定义正文。");
    expect(conceptBodyFromMarkdown("# 标题\n\n" + "字".repeat(7000))).toHaveLength(6000);
  });

  it("keeps the course source quote for asking text", () => {
    const text = [
      "# 标题",
      "",
      "> 课程：[[courses/discrete-math-epp]] D1",
      "",
      "## Definition",
      "",
      "定义正文。",
    ].join("\n");
    expect(conceptBodyFromMarkdown(text)).toBe(
      "> 课程：[[courses/discrete-math-epp]] D1\n\n## Definition\n\n定义正文。",
    );
  });

  it("parses page labels with multiple ranges", () => {
    expect(parsePagesLabel("pp.10–12、386、410")).toEqual([
      { from: 10, to: 12 },
      { from: 386, to: 386 },
      { from: 410, to: 410 },
    ]);
    expect(parsePagesLabel("p.42")).toEqual([{ from: 42, to: 42 }]);
    expect(parsePagesLabel(null)).toEqual([]);
  });
});
