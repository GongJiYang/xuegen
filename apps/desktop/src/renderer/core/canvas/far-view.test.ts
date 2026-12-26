import { describe, expect, it } from "vitest";
import type { MaterialXuegen } from "@shared/material.js";
import {
  farLessonFit,
  farMaterialFit,
  farWholeLines,
  fitFarMeta,
  lessonFarSummary,
  materialFarMeta,
  materialFarMetaShort,
  stripSummaryMarks,
} from "./far-view.js";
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
  it("strips dollar math markers and backticks into plain math text", () => {
    expect(stripSummaryMarks("把 $x^2$ 和 `code` 讲清")).toBe("把 x² 和 code 讲清");
    expect(stripSummaryMarks("$$a+b$$ 与 `c`")).toBe("a+b 与 c");
    expect(stripSummaryMarks(String.raw`把 $2^{2n}-1$ 讲清`)).toBe("把 2^(2n)-1 讲清");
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

describe("far text fit", () => {
  it("counts whole lines from the file height and scale, leaving padding out", () => {
    expect(farWholeLines(240, 0.4, 18)).toBe(4);
    expect(farWholeLines(240, 0.4, 18, 8)).toBe(3);
    expect(farWholeLines(40, 0.4, 18)).toBe(0);
    expect(farWholeLines(240, 0.4, 0)).toBe(0);
  });

  it("fits lesson title and summary lines, hiding when no whole line is left", () => {
    expect(
      farLessonFit({ cardHeight: 400, cardWidth: 480, scale: 0.3, title: "短标题", summary: "小结" }),
    ).toEqual({ titleLines: 1, titleSmall: false, summaryLines: 3 });
    expect(
      farLessonFit({ cardHeight: 400, cardWidth: 480, scale: 0.3, title: "短标题", summary: "" }),
    ).toEqual({ titleLines: 1, titleSmall: false, summaryLines: 0 });
    expect(
      farLessonFit({ cardHeight: 80, cardWidth: 480, scale: 0.3, title: "短标题", summary: "小结" }),
    ).toEqual({ titleLines: 0, titleSmall: true, summaryLines: 0 });
    expect(
      farLessonFit({
        cardHeight: 80,
        cardWidth: 480,
        scale: 0.3,
        title: "短标题",
        summary: "小结",
        minTitleLines: 1,
      }),
    ).toEqual({ titleLines: 1, titleSmall: true, summaryLines: 0 });
  });

  it("drops the title to 13px when it would not fit at the normal far size", () => {
    const fit = farLessonFit({
      cardHeight: 400,
      cardWidth: 300,
      scale: 0.3,
      title: "Concepts and Definitions of the Whole Thing",
      summary: "小结",
    });
    expect(fit.titleSmall).toBe(true);
    expect(fit.titleLines).toBe(3);
  });

  it("fits material title and one-line meta from the file height", () => {
    expect(
      farMaterialFit({ cardHeight: 240, cardWidth: 320, scale: 0.4, title: "CTM 第 4 章" }),
    ).toEqual({ titleLines: 1, titleSmall: false, metaLines: 1 });
    expect(
      farMaterialFit({ cardHeight: 160, cardWidth: 320, scale: 0.3, title: "CTM 第 4 章" }),
    ).toEqual({ titleLines: 1, titleSmall: true, metaLines: 0 });
  });

  it("uses the short material meta when the long one does not fit the far width", () => {
    expect(fitFarMeta("169 节 · 讲过 12 节", "169 节", 160)).toBe("169 节 · 讲过 12 节");
    expect(fitFarMeta("169 节 · 讲过 12 节", "169 节", 60)).toBe("169 节");
    expect(fitFarMeta("共 40 页", "共 40 页", 10)).toBe("共 40 页");
    expect(materialFarMetaShort(material())).toBe("3 节");
    expect(
      materialFarMetaShort(
        material({ sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 40 }] }),
      ),
    ).toBe("共 40 页");
  });
});

describe("far answer and page far overlay", () => {
  it("reserves a line for the answer mark before fitting title and summary", async () => {
    const { farAnswerFit } = await import("./far-view.js");
    const fit = farAnswerFit({
      cardHeight: 400,
      cardWidth: 340,
      scale: 0.3,
      title: "回答标题",
      summary: "回答小结",
    });
    expect(fit.titleLines).toBe(1);
    expect(fit.summaryLines).toBeGreaterThanOrEqual(1);
  });

  it("uses the measured card height instead of the file height for far material meta", async () => {
    const { farOverlayForNode } = await import("./page-far.js");
    const material = {
      id: "m1",
      type: "text" as const,
      x: 0,
      y: 0,
      width: 320,
      height: 240,
      xuegen: {
        kind: "material" as const,
        format: "pdf" as const,
        title: "论文",
        file: "raw/papers/p.pdf",
        status: "ready" as const,
        sections: [
          { id: "s1", level: 1 as const, title: "A", from: 1, to: 2 },
          { id: "s2", level: 1 as const, title: "B", from: 3, to: 4 },
        ],
      },
    };
    const tall = farOverlayForNode({ node: material, cardWidth: 320, cardHeight: 240, scale: 0.3, progress: {} });
    expect(tall?.farBodyLines).toBe(1);
    const short = farOverlayForNode({ node: material, cardWidth: 320, cardHeight: 80, scale: 0.3, progress: {} });
    expect(short?.farBodyLines).toBe(0);
  });
});
