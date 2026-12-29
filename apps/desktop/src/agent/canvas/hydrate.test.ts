// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildConceptNode } from "../../shared/canvas-concept.js";
import { buildMaterialNode } from "../../shared/material.js";
import { emptyCanvasDoc, serializeCanvasDoc } from "../../shared/canvas-doc.js";
import { createCanvas, patchCanvas, readCanvas } from "../canvas-store.js";
import { hydrateConcepts, hydratePageOffsets } from "./hydrate.js";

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

describe("hydratePageOffsets", () => {
  function materialNode(id: string, over: Record<string, unknown> = {}) {
    return buildMaterialNode({
      id,
      x: 0,
      y: 0,
      xuegen: {
        kind: "material",
        format: "pdf",
        title: "书",
        file: "raw/books/epp.pdf",
        status: "ready",
        sections: [{ id: "s1", level: 1, title: "第一章", from: 281, to: 282 }],
        ...over,
      },
    });
  }

  function shelfVault(offset: string | null): string {
    const base = mkdtempSync(join(tmpdir(), "xuegen-hydrate-pages-"));
    bases.push(base);
    const vault = join(base, "vault");
    mkdirSync(join(vault, "wiki", "shelf"), { recursive: true });
    writeFileSync(
      join(vault, "wiki", "shelf", "epp.md"),
      ["---", "kind: book", "file: raw/books/epp.pdf", ...(offset === null ? [] : [`page_offset: ${offset}`]), "---", ""].join("\n"),
      "utf8",
    );
    return vault;
  }

  it("adds pageOffset from the shelf page or matching file, keeps 0, and never writes it into the file", () => {
    const vault = shelfVault("23");
    const doc = emptyCanvasDoc({ title: "C", subject: null, now: "2026-12-22T00:00:00.000Z" });
    const withShelf = materialNode("m1", { shelf: "epp" });
    const withoutShelf = materialNode("m2", { shelf: undefined });
    const hydrated = hydrateConcepts(vault, { ...doc, nodes: [withShelf, withoutShelf] });
    expect(hydrated.nodes[0]?.xuegen.pageOffset).toBe(23);
    expect(hydrated.nodes[1]?.xuegen.pageOffset).toBe(23);
    expect(serializeCanvasDoc(hydrated)).not.toContain("pageOffset");
    const zeroVault = shelfVault("0");
    const zero = hydratePageOffsets(zeroVault, { ...doc, nodes: [withShelf] });
    expect(zero.nodes[0]?.xuegen.pageOffset).toBe(0);
  });

  it("reads the shelf offset again on each canvas read and leaves non-PDF materials unchanged", () => {
    const base = mkdtempSync(join(tmpdir(), "xuegen-hydrate-reread-"));
    bases.push(base);
    const vault = join(base, "vault");
    const home = join(base, "home");
    mkdirSync(join(vault, "wiki", "shelf"), { recursive: true });
    mkdirSync(home, { recursive: true });
    const shelfPath = join(vault, "wiki", "shelf", "epp.md");
    writeFileSync(
      shelfPath,
      ["---", "kind: book", "file: raw/books/epp.pdf", "page_offset: 23", "---", ""].join("\n"),
      "utf8",
    );
    const doc = emptyCanvasDoc({ title: "C", subject: null, now: "2026-12-22T00:00:00.000Z" });
    const md = materialNode("md", { format: "md", file: "raw/articles/a.md", shelf: "epp" });
    const pdf = materialNode("pdf");
    const created = createCanvas(vault, { title: "C", subject: null, today: "2026-12-22", now: "2026-12-22T00:00:00.000Z" }, home);
    patchCanvas(vault, created.id, { addNodes: [pdf, md] }, "2026-12-22T00:00:00.000Z");
    expect(readCanvas(vault, created.id).nodes.find((node) => node.id === "pdf")?.xuegen.pageOffset).toBe(23);
    expect(readCanvas(vault, created.id).nodes.find((node) => node.id === "md")?.xuegen).not.toHaveProperty("pageOffset");
    writeFileSync(
      shelfPath,
      ["---", "kind: book", "file: raw/books/epp.pdf", "page_offset: 5", "---", ""].join("\n"),
      "utf8",
    );
    expect(readCanvas(vault, created.id).nodes.find((node) => node.id === "pdf")?.xuegen.pageOffset).toBe(5);
    writeFileSync(shelfPath, ["---", "kind: book", "file: raw/books/epp.pdf", "---", ""].join("\n"), "utf8");
    expect(readCanvas(vault, created.id).nodes.find((node) => node.id === "pdf")?.xuegen).not.toHaveProperty("pageOffset");
    expect(serializeCanvasDoc({ ...doc, nodes: [pdf] })).not.toContain("pageOffset");
  });
});
