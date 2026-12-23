import { describe, expect, it } from "vitest";
import type { MaterialXuegen } from "@shared/material.js";
import { lessonFarSummary, materialFarMeta, stripSummaryMarks } from "./far-view.js";
import type { SectionProgress } from "./teach-view.js";

function material(over: Partial<MaterialXuegen> = {}): MaterialXuegen {
  return {
    kind: "material",
    format: "pdf",
    title: "Book",
    file: "raw/books/book.pdf",
    pages: 40,
    status: "ready",
    sections: [
      { id: "s1", level: 1, title: "Ch1", from: 1, to: 10 },
      { id: "s2", level: 1, title: "Ch2", from: 11, to: 20 },
      { id: "s3", level: 1, title: "Ch3", from: 21, to: 40 },
    ],
    ...over,
  };
}

function progress(status: SectionProgress["status"]): SectionProgress {
  return { status, lastCardId: null, done: status === "done", total: status === "none" ? 0 : 1 };
}

describe("far-view", () => {
  it("strips dollar math markers and backticks into plain text", () => {
    expect(stripSummaryMarks("把 $x^2$ 和 `code` 讲清")).toBe("把 x^2 和 code 讲清");
    expect(stripSummaryMarks("$$a+b$$ 与 `c`")).toBe("a+b 与 c");
  });

  it("uses summary or falls back to the first sentence of the first paragraph", () => {
    expect(lessonFarSummary("小结里的 $x$ 和 `y`", ["正文。"])).toBe("小结里的 x 和 y");
    expect(lessonFarSummary("", ["第一句。第二句。"])).toBe("第一句。");
    expect(lessonFarSummary("   ", ["第一句！第二句"])).toBe("第一句！");
    expect(lessonFarSummary("", [])).toBe("");
  });

  it("formats material far meta with section count and taught count", () => {
    expect(materialFarMeta(material(), {})).toBe("3 节");
    expect(
      materialFarMeta(material(), { s1: progress("done"), s2: progress("teaching"), s3: progress("none") }),
    ).toBe("3 节 · 讲过 2 节");
    expect(materialFarMeta(material(), { s1: progress("done") })).toBe("3 节 · 讲过 1 节");
  });

  it("falls back to page count or kind when there are no outline sections", () => {
    expect(
      materialFarMeta(
        material({ sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 40 }] }),
        { s1: progress("done") },
      ),
    ).toBe("共 40 页");
    const web = material();
    delete web.pages;
    expect(
      materialFarMeta(
        { ...web, format: "md", file: "raw/articles/a.md", url: "https://x", sections: [] },
        {},
      ),
    ).toBe("网页");
  });
});
