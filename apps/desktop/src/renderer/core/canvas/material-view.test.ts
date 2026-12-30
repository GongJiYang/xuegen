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

  it("labels web md, epub, long PDF, short PDF and everything else", () => {
    expect(
      materialKindOf(materialOf(node({ file: "raw/articles/a.md", format: "md", title: "a", url: "https://x" }))!),
    ).toBe("web");
    expect(materialKindOf(materialOf(node({ file: "raw/books/a.epub", format: "epub", title: "a" }))!)).toBe("book");
    expect(materialKindOf(materialOf(node({ file: "raw/books/a.pdf", format: "pdf", title: "a", pages: 61 }))!)).toBe("book");
    expect(materialKindOf(materialOf(node({ file: "raw/books/a.pdf", format: "pdf", title: "a", pages: 60 }))!)).toBe("paper");
    expect(materialKindOf(materialOf(node({ file: "raw/books/a.pdf", format: "pdf", title: "a" }))!)).toBe("paper");
    expect(materialKindOf(materialOf(node({ file: "raw/articles/a.md", format: "md", title: "a" }))!)).toBe("article");
  });

  it("formats meta for outlines, single sections, web pages, PDFs and needs-model", () => {
    const withPages = materialOf(node({ file: "raw/books/a.pdf", format: "pdf", title: "a", pages: 20, sections: [{ id: "s1", level: 1, title: "A" }, { id: "s2", level: 1, title: "B" }] }))!;
    expect(materialMeta(withPages)).toBe("2 节 · 共 20 页");
    const multiNoPages = materialOf(node({ file: "raw/articles/a.md", format: "md", title: "a", sections: [{ id: "s1", level: 1, title: "A" }, { id: "s2", level: 1, title: "B" }] }))!;
    expect(materialMeta(multiNoPages)).toBe("2 节");
    const article = materialOf(node({ file: "raw/articles/a.md", format: "md", title: "a", sections: [{ id: "s1", level: 1, title: "A" }] }))!;
    expect(materialMeta(article)).toBe("文章");
    const web = materialOf(node({ file: "raw/articles/a.md", format: "md", title: "a", url: "https://example.com/a", sections: [{ id: "s1", level: 1, title: "A" }] }))!;
    expect(materialMeta(web)).toBe("网页");
    const onePdf = materialOf(node({ file: "raw/papers/a.pdf", format: "pdf", title: "a", pages: 20, sections: [{ id: "s1", level: 1, title: "A", from: 1, to: 20 }] }))!;
    expect(materialMeta(onePdf)).toBe("共 20 页");
    const needsModel = materialOf(node({ file: "raw/papers/a.pdf", format: "pdf", title: "a", pages: 40, status: "needs-model", sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 40 }] }))!;
    expect(materialMeta(needsModel)).toBe("共 40 页");
    const noText = materialOf(node({ file: "raw/books/scan.pdf", format: "pdf", title: "Scan", pages: 316, status: "no-text", sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 316 }] }))!;
    expect(materialMeta(noText)).toBe("共 316 页");
  });

  it("groups three levels, attaching third-level sections to their second-level parent", () => {
    const groups = sectionGroups([
      { id: "s1", level: 1, title: "Ch1", from: 1, to: 9 },
      { id: "s2", level: 2, title: "Sec 1", from: 2, to: 4 },
      { id: "s3", level: 3, title: "Sub 1", from: 3, to: 4 },
      { id: "s4", level: 2, title: "Sec 2", from: 5, to: 9 },
      { id: "s5", level: 1, title: "Ch2", from: 10, to: 20 },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.children.map((item) => item.title)).toEqual(["Sec 1", "Sec 2"]);
    expect(groups[0]?.subchildren.s2?.map((item) => item.title)).toEqual(["Sub 1"]);
    expect(groups[1]?.children).toEqual([]);
  });

  it("formats PDF page ranges with printed pages and falls back to PDF pages", () => {
    expect(sectionRange({ id: "s1", level: 1, title: "A", from: 12, to: 18 }, "pdf")).toBe("PDF pp.12–18");
    expect(sectionRange({ id: "s1", level: 1, title: "A", from: 281, to: 282 }, "pdf", 23)).toBe("原书 pp.258–259");
    expect(sectionRange({ id: "s1", level: 1, title: "A", from: 281, to: 281 }, "pdf", 23)).toBe("原书 p.258");
    expect(sectionRange({ id: "s1", level: 1, title: "A", from: 5, to: 5 }, "pdf", 23)).toBe("PDF p.5");
    expect(sectionRange({ id: "s1", level: 1, title: "A", href: "a.xhtml" }, "epub")).toBeNull();
  });

  it("uses file name for path and file sources and given title otherwise", () => {
    expect(placeholderTitleOf({ path: "/tmp/CTM.pdf" })).toBe("CTM.pdf");
    expect(placeholderTitleOf({ file: "raw/books/ctm.pdf" })).toBe("ctm.pdf");
    expect(placeholderTitleOf({ shelf: "ctm" }, "CTM 第 4 章")).toBe("CTM 第 4 章");
    expect(placeholderTitleOf({ url: "https://example.com/a" })).toBe("https://example.com/a");
    expect(placeholderTitleOf({ url: "https://example.com/a", title: "论文标题" })).toBe("论文标题");
    expect(placeholderTitleOf({ url: "https://example.com/a", title: "论文标题" }, "给定的")).toBe("给定的");
  });
});
