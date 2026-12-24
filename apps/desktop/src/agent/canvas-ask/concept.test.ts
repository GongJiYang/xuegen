// @vitest-environment node
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildConceptNode } from "../../shared/canvas-concept.js";
import { hydrateConcepts } from "../canvas/hydrate.js";
import { readCanvas } from "../canvas-store.js";
import { runCanvasAsk } from "./run.js";
import { answerResponse, makeAskDeps, setupAskFixture, type AskFixture } from "./test-helpers.js";

const fixtures: AskFixture[] = [];
afterEach(() => {
  for (const fixture of fixtures.splice(0)) rmSync(fixture.base, { recursive: true, force: true });
});

describe("runCanvasAsk on a concept card", () => {
  it("uses hydrated concept text and the original pages from material + pages, and writes no text into the concept node", async () => {
    const path = "wiki/knowledge/concepts/demo/010-alpha.md";
    const concept = buildConceptNode({
      id: "k1",
      x: 2000,
      y: 0,
      path,
      title: "甲概念",
      summary: "甲的定义。",
      course: "demo-course",
      chapter: "Ch1",
      section: "§1.1",
      pages: "pp.2–3",
      lesson: "D1",
      lessonDate: "2026-12-01",
      material: "m1",
      sections: ["s1"],
    });
    const f = setupAskFixture({ extraNodes: [concept] });
    fixtures.push(f);
    mkdirSync(join(f.vault, "wiki/knowledge/concepts/demo"), { recursive: true });
    writeFileSync(
      join(f.vault, path),
      ["---", "sources: []", "---", "", "# 甲概念", "", "## Definition", "", "CONCEPT_BODY", "", "## Sources", "", "- 出处"].join("\n"),
      "utf8",
    );
    const base = makeAskDeps(f, { complete: vi.fn().mockResolvedValue(answerResponse()) });
    const complete = vi.fn().mockResolvedValue(answerResponse());
    const deps = {
      ...base,
      readDoc: (id: string) => hydrateConcepts(f.vault, readCanvas(f.vault, id)),
      complete,
    };
    const reply = await runCanvasAsk(
      { type: "canvas-ask", requestId: "r1", canvasId: f.canvasId, nodeId: "k1", question: "为什么？" },
      deps,
    );
    expect(reply.ok).toBe(true);
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user).toContain("CONCEPT_BODY");
    expect(user).toContain("资料《Book》");
    expect(user).toContain("pp.2–3");
    expect(user).toContain("L1");
    expect(user).not.toContain("L5");
    if (!reply.ok) return;
    const doc = readCanvas(f.vault, f.canvasId);
    const answer = doc.nodes.find((node) => node.id === reply.nodeId);
    expect(answer?.xuegen.source).toEqual({ node: "k1", material: "m1", section: "s1" });
    const conceptAfter = doc.nodes.find((node) => node.id === "k1");
    expect(conceptAfter?.text).toBeUndefined();
    expect(JSON.stringify(doc)).not.toContain("CONCEPT_BODY");
  });
});
