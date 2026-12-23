import { describe, expect, it } from "vitest";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import {
  materialKindOf,
  materialMeta,
  materialOf,
  placeholderTitleOf,
  sectionGroups,
  sectionRange,
} from "./material-view.js";

function node(xuegen: Record<string, unknown>): CanvasDocNode {
  return {
    id: "m1",
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 200,
    xuegen: { kind: "material", ...xuegen },
  };
}

describe("material-view", () => {
  it("reads a material node and falls back for missing optional fields", () => {
    const material = materialOf(
      node({
        format: "pdf",
        title: "Book",
        file: "raw/books/book.pdf",
        pages: 20,
        status: "ready",
        sections: [{ id: "s1", level: 1, title: "Ch1", from: 1, to: 20 }],
      }),
    );
    expect(material).toMatchObject({ format: "pdf", title: "Book", file: "raw/books/book.pdf", pages: 20 });
    expect(materialOf(node({ text: "legacy" }))).toBeNull();
  });

  it("labels kind by path then url then article", () => {
    expect(materialKindOf(materialOf(node({ file: "raw/books/a.pdf", format: "pdf", title: "a" }))!)).toBe("book");
    expect(materialKindOf(materialOf(node({ file: "raw/papers/a.pdf", format: "pdf", title: "a" }))!)).toBe("paper");
    expect(
      materialKindOf(materialOf(node({ file: "raw/articles/a.md", format: "md", title: "a", url: "https://x" }))!),
    ).toBe("web");
    expect(materialKindOf(materialOf(node({ file: "raw/articles/a.md", format: "md", title: "a" }))!)).toBe("article");
  });

  it("formats meta with and without pages", () => {
    const withPages = materialOf(node({ file: "raw/books/a.pdf", format: "pdf", title: "a", pages: 20, sections: [{ id: "s1", level: 1, title: "A" }, { id: "s2", level: 1, title: "B" }] }))!;
    expect(materialMeta(withPages)).toBe("2 节 · 共 20 页");
    const noPages = materialOf(node({ file: "raw/articles/a.md", format: "md", title: "a", sections: [{ id: "s1", level: 1, title: "A" }] }))!;
    expect(materialMeta(noPages)).toBe("1 节");
  });

  it("groups sections into first level with second-level children", () => {
    const groups = sectionGroups([
      { id: "s1", level: 1, title: "Ch1", from: 1, to: 9 },
      { id: "s2", level: 2, title: "Sec 1", from: 2, to: 4 },
      { id: "s3", level: 2, title: "Sec 2", from: 5, to: 9 },
      { id: "s4", level: 1, title: "Ch2", from: 10, to: 20 },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.children.map((item) => item.title)).toEqual(["Sec 1", "Sec 2"]);
    expect(groups[1]?.children).toEqual([]);
  });

  it("formats PDF page ranges only when from and to exist", () => {
    expect(sectionRange({ id: "s1", level: 1, title: "A", from: 12, to: 18 }, "pdf")).toBe("p.12–18");
    expect(sectionRange({ id: "s1", level: 1, title: "A", href: "a.xhtml" }, "epub")).toBeNull();
  });

  it("uses file name for path and file sources and given title otherwise", () => {
    expect(placeholderTitleOf({ path: "/tmp/CTM.pdf" })).toBe("CTM.pdf");
    expect(placeholderTitleOf({ file: "raw/books/ctm.pdf" })).toBe("ctm.pdf");
    expect(placeholderTitleOf({ shelf: "ctm" }, "CTM 第 4 章")).toBe("CTM 第 4 章");
    expect(placeholderTitleOf({ url: "https://example.com/a" })).toBe("https://example.com/a");
  });
});
