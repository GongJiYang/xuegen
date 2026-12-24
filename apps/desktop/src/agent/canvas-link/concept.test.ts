// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildConceptNode, type ConceptXuegen } from "../../shared/canvas-concept.js";
import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import { emptyCanvasDoc } from "../../shared/canvas-doc.js";
import { normalizeLearning } from "../../shared/learning-flow/settings.js";
import { hydrateConcepts } from "../canvas/hydrate.js";
import { createCanvas, patchCanvas, readCanvas } from "../canvas-store.js";
import { linkCandidates } from "./candidates.js";
import type { CanvasLinkDeps } from "./deps.js";
import { runCanvasLink } from "./run.js";

const NOW = "2026-12-22T10:00:00.000Z";
const bases: string[] = [];
afterEach(() => {
  for (const base of bases.splice(0)) rmSync(base, { recursive: true, force: true });
});

function concept(id: string, course: string, chapter: string | null, path = `wiki/knowledge/concepts/demo/${id}.md`): CanvasDocNode {
  const xuegen: ConceptXuegen = {
    kind: "concept",
    path,
    title: `概念${id}`,
    summary: `小结${id}`,
    course,
    chapter,
    section: chapter === null ? null : "§1.1",
    pages: null,
    lesson: null,
    lessonDate: null,
  };
  return buildConceptNode({ id, x: 0, y: 0, ...xuegen });
}

function card(id: string): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 480,
    height: 200,
    text: `卡${id}`,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: `卡${id}`, paragraphs: [`卡${id}`], terms: [] },
      summary: `卡小结${id}`,
      source: { material: "m1", section: "s1", title: "第一节" },
      at: NOW,
    },
  };
}

describe("concept cards in canvas-link", () => {
  it("does not offer same-course same-chapter concepts as candidates, but offers other chapters and cards", () => {
    const doc: CanvasDoc = {
      ...emptyCanvasDoc({ title: "C", subject: null, now: NOW }),
      nodes: [
        concept("new", "demo", "Ch1"),
        concept("same", "demo", "Ch1"),
        concept("otherChapter", "demo", "Ch2"),
        concept("otherCourse", "other", "Ch1"),
        card("card"),
      ],
    };
    const ids = linkCandidates(doc, doc.nodes[0]!).map((node) => node.id);
    expect(ids).toEqual(["otherChapter", "otherCourse", "card"]);
  });

  it("links to a concept card and never writes hydrated concept text into the canvas file", async () => {
    const base = mkdtempSync(join(tmpdir(), "xuegen-link-concept-"));
    bases.push(base);
    const home = join(base, "home");
    const vault = join(base, "vault");
    mkdirSync(home, { recursive: true });
    mkdirSync(join(vault, "wiki/knowledge/concepts/demo"), { recursive: true });
    const path = "wiki/knowledge/concepts/demo/new.md";
    writeFileSync(join(vault, path), "# 新概念\n\n## Definition\n\nNEW_CONCEPT_BODY\n", "utf8");
    const created = createCanvas(vault, { title: "C", subject: null, today: "2026-12-22", now: NOW }, home);
    const conceptNode = concept("new", "demo", "Ch1", path);
    patchCanvas(vault, created.id, { addNodes: [card("old"), conceptNode] }, NOW);
    const complete = vi.fn().mockResolvedValue(
      JSON.stringify({
        to: 1,
        from_quote: "旧句",
        new_quote: "新句",
        strength: 5,
        label: "反过来的流",
        reason: "前面讲 A，现在讲 B，正好对上。",
      }),
    );
    const deps: CanvasLinkDeps = {
      readDoc: (id) => hydrateConcepts(vault, readCanvas(vault, id)),
      patchDoc: (id, patch, at) => {
        patchCanvas(vault, id, patch, at);
      },
      complete,
      settings: () => normalizeLearning({}),
      now: () => NOW,
      newId: (prefix) => `${prefix}1`,
    };
    const reply = await runCanvasLink(
      { type: "canvas-link", requestId: "r1", canvasId: created.id, nodeId: "new" },
      deps,
    );
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: "e1" });
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user).toContain("NEW_CONCEPT_BODY");
    const doc = readCanvas(vault, created.id);
    expect(doc.edges).toHaveLength(1);
    expect(doc.nodes.find((node) => node.id === "new")?.text).toBeUndefined();
    expect(JSON.stringify(doc)).not.toContain("NEW_CONCEPT_BODY");
  });
});
