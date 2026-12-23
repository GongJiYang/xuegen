import { describe, expect, it } from "vitest";
import type { RunExecFile } from "../tools/run-script.js";
import { extractOutline } from "./outline.js";
import { pdfTitleFromXml } from "./pdf-title.js";

function font(id: number, size: number): string {
  return `<fontspec id="${id}" size="${size}" family="Test" color="#000000"/>`;
}

function text(
  content: string,
  options: { top: number; font: number; left?: number; width?: number; height?: number },
): string {
  return `<text top="${options.top}" left="${options.left ?? 100}" width="${options.width ?? 300}" height="${options.height ?? 20}" font="${options.font}">${content}</text>`;
}

function page(number: number, body: string, height = 1000): string {
  return `<page number="${number}" position="absolute" top="0" left="0" height="${height}" width="800">${body}</page>`;
}

function doc(...pages: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?><pdf2xml>${pages.join("")}</pdf2xml>`;
}

describe("pdfTitleFromXml", () => {
  it("joins the largest font lines in reading order and treats sizes within 1 as one tier", () => {
    const xml = doc(
      page(
        1,
        [
          font(0, 26),
          font(1, 25),
          font(2, 12),
          text("Joint-Embedding Predictive Architecture", { top: 220, font: 1 }),
          text("Small Author", { top: 300, font: 2 }),
          text("Self-Supervised Learning from Images with a", { top: 180, font: 0 }),
        ].join(""),
      ),
    );
    expect(pdfTitleFromXml(xml)).toBe(
      "Self-Supervised Learning from Images with a Joint-Embedding Predictive Architecture",
    );
  });

  it("joins a line ending with a hyphen without a space", () => {
    const xml = doc(
      page(1, [font(0, 24), text("Self-", { top: 100, font: 0 }), text("Supervised Learning", { top: 124, font: 0 })].join("")),
    );
    expect(pdfTitleFromXml(xml)).toBe("Self-Supervised Learning");
  });

  it("drops the larger vertical arXiv sidebar and picks the title", () => {
    const xml = doc(
      page(
        1,
        [
          font(0, 30),
          font(1, 24),
          text("arXiv:1706.03762v7 [cs.CL]", { top: 100, left: 48, width: 0, height: 27, font: 0 }),
          text("Vertical Sidebar", { top: 160, left: 20, width: 4, height: 60, font: 0 }),
          text("Attention Is All You Need", { top: 200, left: 180, width: 400, height: 22, font: 1 }),
        ].join(""),
      ),
    );
    expect(pdfTitleFromXml(xml)).toBe("Attention Is All You Need");
  });

  it("skips a larger conference name and a larger Abstract and uses the next tier", () => {
    const conference = doc(
      page(
        1,
        [
          font(0, 28),
          font(1, 20),
          text("Proceedings of the 2024 Conference on Testing", { top: 100, font: 0 }),
          text("A Real Paper Title", { top: 200, font: 1 }),
        ].join(""),
      ),
    );
    expect(pdfTitleFromXml(conference)).toBe("A Real Paper Title");
    const abstract = doc(
      page(
        1,
        [
          font(0, 28),
          font(1, 20),
          text("Abstract", { top: 100, font: 0 }),
          text("A Real Paper Title", { top: 200, font: 1 }),
        ].join(""),
      ),
    );
    expect(pdfTitleFromXml(abstract)).toBe("A Real Paper Title");
  });

  it.each(["abstract", "Abstract", "摘要", "contents", "Contents", "目录"])(
    "skips the heading %s",
    (heading) => {
      const xml = doc(
        page(
          1,
          [
            font(0, 28),
            font(1, 20),
            text(heading, { top: 100, font: 0 }),
            text("A Real Paper Title", { top: 200, font: 1 }),
          ].join(""),
        ),
      );
      expect(pdfTitleFromXml(xml)).toBe("A Real Paper Title");
    },
  );

  it("skips a tier that is all digits and only looks at the first three tiers", () => {
    const xml = doc(
      page(
        1,
        [
          font(0, 30),
          font(1, 20),
          font(2, 14),
          text("2024 1234", { top: 100, font: 0 }),
          text("A Real Paper Title", { top: 200, font: 1 }),
          text("Another Line", { top: 260, font: 2 }),
        ].join(""),
      ),
    );
    expect(pdfTitleFromXml(xml)).toBe("A Real Paper Title");
    const none = doc(
      page(
        1,
        [
          font(0, 30),
          font(1, 20),
          font(2, 14),
          text("12345", { top: 100, font: 0 }),
          text("67890", { top: 200, font: 1 }),
          text("---", { top: 260, font: 2 }),
        ].join(""),
      ),
    );
    expect(pdfTitleFromXml(none)).toBeNull();
  });

  it("ignores text below the upper 60 percent of the page", () => {
    const xml = doc(
      page(
        1,
        [
          font(0, 30),
          font(1, 20),
          text("Big Footer Text", { top: 700, font: 0 }),
          text("A Real Paper Title", { top: 200, font: 1 }),
        ].join(""),
      ),
    );
    expect(pdfTitleFromXml(xml)).toBe("A Real Paper Title");
  });

  it("uses the first of the first two pages that has text", () => {
    const xml = doc(
      page(1, ""),
      page(
        2,
        [font(0, 24), text("Title On Second Page", { top: 150, font: 0 })].join(""),
      ),
    );
    expect(pdfTitleFromXml(xml)).toBe("Title On Second Page");
  });

  it("returns null when no tier looks like a title", () => {
    const xml = doc(
      page(
        1,
        [font(0, 28), text("Abstract", { top: 100, font: 0 }), text("12345", { top: 200, font: 0 })].join(""),
      ),
    );
    expect(pdfTitleFromXml(xml)).toBeNull();
  });
});

function scriptedExec(options: { pages: number; infoTitle?: string; xml: string }): RunExecFile {
  return (file, _args, _options, callback) => {
    if (file === "pdfinfo") {
      callback(null, `Pages: ${options.pages}\nTitle: ${options.infoTitle ?? ""}\nAuthor: \n`, "");
      return;
    }
    if (file === "pdftohtml") {
      callback(null, options.xml, "");
      return;
    }
    if (file === "pdftotext") {
      callback(null, "some text ".repeat(50), "");
      return;
    }
    callback(new Error(`unexpected ${file}`), "", "");
  };
}

const titledXml = doc(page(1, [font(0, 26), text("A Real Paper Title", { top: 120, font: 0 })].join("")));
const invalidXml = doc(page(1, [font(0, 26), text("Abstract", { top: 120, font: 0 })].join("")));

describe("extractOutline pdf title fallback", () => {
  it("uses the first page largest text when pdfinfo has no title", async () => {
    const outline = await extractOutline(
      "/tmp/paper.pdf",
      scriptedExec({ pages: 5, xml: titledXml }),
    );
    expect(outline.title).toBe("A Real Paper Title");
  });

  it("falls back to the file name when no page tier is a title", async () => {
    const outline = await extractOutline(
      "/tmp/No__Title   Here.pdf",
      scriptedExec({ pages: 5, xml: invalidXml }),
    );
    expect(outline.title).toBe("No Title Here");
  });

  it("skips the page text for PDFs over 60 pages and uses the file name", async () => {
    const outline = await extractOutline(
      "/tmp/Long__Book.pdf",
      scriptedExec({ pages: 61, xml: titledXml }),
    );
    expect(outline.title).toBe("Long Book");
  });

  it("keeps a usable pdfinfo title ahead of the page text", async () => {
    const outline = await extractOutline(
      "/tmp/paper.pdf",
      scriptedExec({ pages: 5, infoTitle: "Info Title", xml: titledXml }),
    );
    expect(outline.title).toBe("Info Title");
  });
});
