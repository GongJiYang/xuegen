import { describe, expect, it } from "vitest";
import {
  buildMaterialNode,
  materialCanvasTitle,
  materialHeight,
  materialText,
  outlineToSections,
  type MaterialSection,
} from "./material.js";
import { isDataRequest } from "./data-protocol.js";

describe("outlineToSections", () => {
  it("keeps two levels and computes to from the next same-or-higher item", () => {
    const sections = outlineToSections(
      [
        { level: 1, title: "Ch1", page: 1 },
        { level: 2, title: "Sec 1.1", page: 3 },
        { level: 2, title: "Sec 1.2", page: 8 },
        { level: 1, title: "Ch2", page: 12 },
      ],
      20,
    );
    expect(sections).toEqual([
      { id: "s1", level: 1, title: "Ch1", from: 1, to: 11 },
      { id: "s2", level: 2, title: "Sec 1.1", from: 3, to: 7 },
      { id: "s3", level: 2, title: "Sec 1.2", from: 8, to: 11 },
      { id: "s4", level: 1, title: "Ch2", from: 12, to: 20 },
    ]);
  });

  it("keeps three levels and merges the fourth level into the third", () => {
    const sections = outlineToSections(
      [
        { level: 1, title: "Ch1", page: 1 },
        { level: 2, title: "Sec 1", page: 2 },
        { level: 3, title: "Sub 1", page: 3 },
        { level: 4, title: "Deep", page: 4 },
        { level: 2, title: "Sec 2", page: 5 },
        { level: 1, title: "Ch2", page: 10 },
      ],
      20,
    );
    expect(sections).toEqual([
      { id: "s1", level: 1, title: "Ch1", from: 1, to: 9 },
      { id: "s2", level: 2, title: "Sec 1", from: 2, to: 4 },
      { id: "s3", level: 3, title: "Sub 1", from: 3, to: 4 },
      { id: "s4", level: 2, title: "Sec 2", from: 5, to: 9 },
      { id: "s5", level: 1, title: "Ch2", from: 10, to: 20 },
    ]);
  });

  it("normalizes spaces before numbering dots in titles", () => {
    const sections = outlineToSections(
      [
        { level: 1, title: "1 . Introduction", page: 1 },
        { level: 2, title: "A.1 . Pretraining", page: 3 },
      ],
      10,
    );
    expect(sections.map((section) => section.title)).toEqual(["1. Introduction", "A.1. Pretraining"]);
  });

  it("drops out-of-order, out-of-range and duplicate items, cleans and caps titles", () => {
    const long = "x".repeat(200);
    const sections = outlineToSections(
      [
        { level: 1, title: "  First   Chapter  ", page: 5 },
        { level: 2, title: "Backwards", page: 3 },
        { level: 2, title: "Too far", page: 99 },
        { level: 2, title: "Zero", page: 0 },
        { level: 2, title: "First Chapter", page: 5 },
        { level: 2, title: long, page: 7 },
        { level: 1, title: "Last", page: 10 },
      ],
      12,
    );
    expect(sections).toHaveLength(3);
    expect(sections[0]).toEqual({ id: "s1", level: 1, title: "First Chapter", from: 5, to: 9 });
    expect(sections[1]?.title).toHaveLength(120);
    expect(sections[1]?.to).toBe(9);
    expect(sections[2]).toEqual({ id: "s3", level: 1, title: "Last", from: 10, to: 12 });
  });

  it("returns empty for zero or one item", () => {
    expect(outlineToSections([], 10)).toEqual([]);
    expect(outlineToSections([{ level: 1, title: "Only", page: 1 }], 10)).toEqual([]);
    expect(
      outlineToSections(
        [
          { level: 1, title: "A", page: 1 },
          { level: 1, title: "B", page: 50 },
        ],
        10,
      ),
    ).toEqual([]);
  });

  it("drops the deepest levels first when there are more than 400 items", () => {
    const items = Array.from({ length: 401 }, (_, index) => ({
      level: index % 2 === 0 ? 1 : 2,
      title: `T${index}`,
      page: index + 1,
    }));
    const sections = outlineToSections(items, 500);
    expect(sections).toHaveLength(201);
    expect(sections.every((section) => section.level === 1)).toBe(true);
    expect(sections[0]).toEqual({ id: "s1", level: 1, title: "T0", from: 1, to: 2 });
    const deep = Array.from({ length: 450 }, (_, index) => ({
      level: (index % 3) + 1,
      title: `D${index}`,
      page: Math.floor(index / 3) + 1,
    }));
    const trimmed = outlineToSections(deep, 200);
    expect(trimmed).toHaveLength(300);
    expect(trimmed.every((section) => section.level <= 2)).toBe(true);
  });
});

describe("material node helpers", () => {
  it("builds Obsidian text with a title and one list line per section, capped at 60 lines", () => {
    const sections: MaterialSection[] = Array.from({ length: 100 }, (_, index) => ({
      id: `s${index + 1}`,
      level: index % 3 === 0 ? 1 : 2,
      title: `Section ${index}`,
      from: index + 1,
      to: index + 1,
    }));
    const text = materialText("Big Book", sections);
    const lines = text.split("\n");
    expect(lines).toHaveLength(60);
    expect(lines[0]).toBe("# Big Book");
    expect(lines[1]).toBe("- Section 0");
    expect(lines[2]).toBe("  - Section 1");
    expect(lines.at(-1)).toBe("…还有 42 节");
  });

  it("indents third-level sections in Obsidian text", () => {
    expect(
      materialText("Book", [
        { id: "s1", level: 1, title: "Part", from: 1, to: 9 },
        { id: "s2", level: 2, title: "Chapter", from: 1, to: 9 },
        { id: "s3", level: 3, title: "Section", from: 1, to: 9 },
      ]),
    ).toBe("# Book\n- Part\n  - Chapter\n    - Section");
  });

  it("builds a canvas title up to 80 characters, breaking at a word boundary", () => {
    const short = "A Short Title";
    expect(materialCanvasTitle(short)).toBe(short);
    const long = "Understanding Distributed Systems and Consensus Protocols in Modern Computer Networks with Fault Tolerance";
    const title = materialCanvasTitle(long);
    expect(Array.from(title).length).toBeLessThanOrEqual(80);
    expect(title.endsWith("…")).toBe(true);
    const head = title.slice(0, -1);
    expect(long.startsWith(head)).toBe(true);
    expect(head.endsWith(" ")).toBe(false);
    expect(long.charAt(head.length)).toBe(" ");
  });

  it("keeps all sections when they fit", () => {
    const text = materialText("Small", [
      { id: "s1", level: 1, title: "One", from: 1, to: 2 },
      { id: "s2", level: 2, title: "Two", from: 3, to: 4 },
    ]);
    expect(text).toBe("# Small\n- One\n  - Two");
  });

  it("uses width 320 and caps height at 480", () => {
    expect(materialHeight(0)).toBeLessThanOrEqual(480);
    expect(materialHeight(50)).toBe(480);
    const sections: MaterialSection[] = [
      { id: "s1", level: 1, title: "One", from: 1, to: 2 },
      { id: "s2", level: 1, title: "Two", from: 3, to: 4 },
    ];
    const node = buildMaterialNode({
      id: "m1",
      x: 10,
      y: 20,
      xuegen: {
        kind: "material",
        format: "pdf",
        title: "Book",
        file: "raw/books/book.pdf",
        pages: 4,
        status: "ready",
        sections,
      },
    });
    expect(node.type).toBe("text");
    expect(node.width).toBe(320);
    expect(node.height).toBeLessThanOrEqual(480);
    expect(node.xuegen.kind).toBe("material");
    expect(node.text).toContain("# Book");
    expect(node.text).toContain("- One");
  });
});

describe("material guards", () => {
  it("accepts canvas.addMaterial and material.choices requests", () => {
    const valid: unknown[] = [
      { kind: "material.choices" },
      { kind: "canvas.addMaterial", id: "2026-12-22-01", source: { path: "/tmp/a.pdf" }, x: 1, y: 2 },
      { kind: "canvas.addMaterial", id: "notes", source: { shelf: "epp" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { file: "raw/papers/a.pdf" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { file: "clippings/a.md" }, x: -3, y: 4.5 },
      { kind: "canvas.addMaterial", id: "notes", source: { url: "https://example.com/post" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { url: "https://example.com/post", title: "A Paper Title" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { url: "https://example.com/post", title: "x".repeat(120) }, x: 0, y: 0 },
      { kind: "material.open", file: "raw/books/a.pdf" },
      { kind: "material.open", file: "clippings/a.md" },
    ];
    for (const request of valid) {
      expect(isDataRequest(request), JSON.stringify(request)).toBe(true);
    }
  });

  it("rejects relative paths, too-long paths, extra keys and malformed sources", () => {
    const invalid: unknown[] = [
      { kind: "material.choices", extra: 1 },
      { kind: "canvas.addMaterial", id: "notes", source: { path: "relative.md" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { path: `/${"a".repeat(4096)}` }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { path: "" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { path: "/tmp/a.md", shelf: "x" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: {}, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { shelf: "Bad_Slug" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { file: "../a.md" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { file: "raw/../a.md" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { file: "/tmp/a.md" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { url: "" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { url: "https://example.com/post", title: "" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { url: "https://example.com/post", title: "   " }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { url: "https://example.com/post", title: "x".repeat(121) }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { url: "https://example.com/post", title: 3 }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { path: "/tmp/a.md", title: "x" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { url: "https://example.com/\n" }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { url: `https://${"a".repeat(4096)}` }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { path: "/tmp/a.md" }, x: Number.NaN, y: 0 },
      { kind: "canvas.addMaterial", id: "notes", source: { path: "/tmp/a.md" }, x: 0, y: 0, extra: 1 },
      { kind: "canvas.addMaterial", id: "notes", source: { path: "/tmp/a.md", extra: 1 }, x: 0, y: 0 },
      { kind: "canvas.addMaterial", id: "bad/id", source: { path: "/tmp/a.md" }, x: 0, y: 0 },
      { kind: "material.open", file: "wiki/a.md" },
      { kind: "material.open", file: "raw/../a.md" },
      { kind: "material.open", file: "/tmp/a.pdf" },
      { kind: "material.open", file: "raw/a.md", extra: 1 },
    ];
    for (const request of invalid) {
      expect(isDataRequest(request), JSON.stringify(request)).toBe(false);
    }
  });
});
