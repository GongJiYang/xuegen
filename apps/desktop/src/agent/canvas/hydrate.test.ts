// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildConceptNode } from "../../shared/canvas-concept.js";
import { emptyCanvasDoc } from "../../shared/canvas-doc.js";
import { hydrateConcepts } from "./hydrate.js";

const bases: string[] = [];
afterEach(() => {
  for (const base of bases.splice(0)) rmSync(base, { recursive: true, force: true });
});

describe("hydrateConcepts", () => {
  it("reads concept body into memory, strips frontmatter/H1/Sources/Related Concepts and fills missing pages empty", () => {
    const base = mkdtempSync(join(tmpdir(), "xuegen-hydrate-"));
    bases.push(base);
    const vault = join(base, "vault");
    const path = "wiki/knowledge/concepts/demo/010-alpha.md";
    mkdirSync(join(vault, "wiki/knowledge/concepts/demo"), { recursive: true });
    writeFileSync(
      join(vault, path),
      [
        "---",
        "sources: []",
        "---",
        "",
        "# 甲概念",
        "",
        "## Definition",
        "",
        "甲的定义。",
        "",
        "## Related Concepts",
        "",
        "- [[other]]",
        "",
        "## Sources",
        "",
        "- 出处",
      ].join("\n"),
      "utf8",
    );
    const doc = emptyCanvasDoc({ title: "T", subject: "demo", now: "2026-12-22T00:00:00.000Z" });
    const good = buildConceptNode({
      id: "k1",
      x: 0,
      y: 0,
      path,
      title: "甲概念",
      summary: "甲的定义。",
      course: "demo-course",
      chapter: "Ch1",
      section: "§1.1",
      pages: "pp.1–2",
      lesson: null,
      lessonDate: null,
    });
    const missing = buildConceptNode({
      id: "k2",
      x: 0,
      y: 0,
      path: "wiki/knowledge/concepts/demo/999-missing.md",
      title: "缺失",
      summary: "",
      course: "demo-course",
      chapter: null,
      section: null,
      pages: null,
      lesson: null,
      lessonDate: null,
    });
    const hydrated = hydrateConcepts(vault, { ...doc, nodes: [good, missing] });
    expect(hydrated.nodes[0]?.text).toContain("甲的定义。");
    expect(hydrated.nodes[0]?.text).not.toContain("Sources");
    expect(hydrated.nodes[0]?.text).not.toContain("Related Concepts");
    expect(hydrated.nodes[0]?.text).not.toContain("# 甲概念");
    expect(hydrated.nodes[1]?.text).toBe("");
    expect(good.text).toBeUndefined();
  });
});
