// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { RunExecFile } from "../tools/run-script.js";
import { cleanPdfTitle, extractOutline, parsePdfOutline } from "./outline.js";
import { buildPdf } from "./pdf-fixture.js";

function hasCommand(command: string, args: string[]): boolean {
  try {
    execFileSync(command, args, { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

const hasPoppler = hasCommand("pdftohtml", ["-v"]) && hasCommand("pdfinfo", ["-v"]) && hasCommand("pdftotext", ["-v"]);
const hasZip = hasCommand("zip", ["-v"]);
const hasUnzip = hasCommand("unzip", ["-v"]);

let dir: string | null = null;

function tempDir(): string {
  dir = mkdtempSync(join(tmpdir(), "xuegen-outline-"));
  return dir;
}

afterEach(() => {
  if (dir !== null) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

function fakeExec(error: Error): RunExecFile {
  return (_file, _args, _options, callback) => callback(error, "", "");
}

describe("parsePdfOutline", () => {
  it("restores XML entities, strips inline tags and reads nesting as levels", () => {
    const xml = [
      "<pdf2xml>",
      "<outline>",
      '<item page="1">A &amp; B &lt;b&gt;Bold&lt;/b&gt;</item>',
      "<outline>",
      '<item page="2">  Sec&#x2014;1  </item>',
      "</outline>",
      '<item page="5">C &lt;i&gt;It&lt;/i&gt;</item>',
      "</outline>",
      "</pdf2xml>",
    ].join("\n");
    expect(parsePdfOutline(xml)).toEqual([
      { level: 1, title: "A & B Bold", page: 1 },
      { level: 2, title: "Sec—1", page: 2 },
      { level: 1, title: "C It", page: 5 },
    ]);
  });
});

describe("cleanPdfTitle", () => {
  it("falls back to the file name with underscores and repeated spaces collapsed", () => {
    expect(cleanPdfTitle("", "/tmp/My__Great   Book.pdf")).toBe("My Great Book");
    expect(cleanPdfTitle("My__Great   Book.pdf", "/tmp/My__Great   Book.pdf")).toBe("My Great Book");
    expect(cleanPdfTitle("My__Great   Book", "/tmp/My__Great   Book.pdf")).toBe("My Great Book");
  });

  it("falls back when the metadata title is garbled, otherwise keeps it", () => {
    expect(cleanPdfTitle("????", "/tmp/a.pdf")).toBe("a");
    expect(cleanPdfTitle("Ã¤Â¸Â­æ–‡", "/tmp/a.pdf")).toBe("a");
    expect(cleanPdfTitle("A Normal Title", "/tmp/a.pdf")).toBe("A Normal Title");
  });
});

describe("extractOutline markdown", () => {
  it("splits by # and ## headings with line numbers", async () => {
    const base = tempDir();
    const file = join(base, "notes.md");
    writeFileSync(file, "# Title\n\n## Part A\nbody\n# Part B\nend", "utf8");
    const outline = await extractOutline(file);
    expect(outline).toEqual({
      format: "md",
      title: "Title",
      status: "ready",
      sections: [
        { id: "s1", level: 1, title: "Title", from: 1, to: 2 },
        { id: "s2", level: 2, title: "Part A", from: 3, to: 4 },
        { id: "s3", level: 1, title: "Part B", from: 5, to: 6 },
      ],
    });
  });

  it("makes the whole file one section when there are no headings", async () => {
    const base = tempDir();
    const file = join(base, "plain_text.txt");
    writeFileSync(file, "just some text", "utf8");
    const outline = await extractOutline(file);
    expect(outline).toEqual({
      format: "md",
      title: "plain text",
      status: "ready",
      sections: [{ id: "s1", level: 1, title: "plain text", from: 1, to: 1 }],
    });
  });
});

describe("extractOutline pdf", () => {
  it.runIf(hasPoppler)("reads real bookmarks, title, author and page ranges", async () => {
    const base = tempDir();
    const file = join(base, "book.pdf");
    writeFileSync(
      file,
      buildPdf({
        pages: ["one", "two", "three"],
        title: "Real Book",
        author: "Ann Author",
        outline: [
          {
            title: "Chapter One",
            page: 1,
            children: [
              { title: "Section A", page: 1 },
              { title: "Section B", page: 2, children: [{ title: "Sub", page: 2 }] },
            ],
          },
          { title: "Chapter Two", page: 3 },
        ],
      }),
    );
    const outline = await extractOutline(file);
    expect(outline.format).toBe("pdf");
    expect(outline.title).toBe("Real Book");
    expect(outline.author).toBe("Ann Author");
    expect(outline.pages).toBe(3);
    expect(outline.status).toBe("ready");
    expect(outline.sections).toEqual([
      { id: "s1", level: 1, title: "Chapter One", from: 1, to: 2 },
      { id: "s2", level: 2, title: "Section A", from: 1, to: 1 },
      { id: "s3", level: 2, title: "Section B", from: 2, to: 2 },
      { id: "s4", level: 3, title: "Sub", from: 2, to: 2 },
      { id: "s5", level: 1, title: "Chapter Two", from: 3, to: 3 },
    ]);
  });

  it.runIf(hasPoppler)("uses the file name title when pdfinfo has no title", async () => {
    const base = tempDir();
    const file = join(base, "My__Notes   One.pdf");
    writeFileSync(file, buildPdf({ pages: ["a"], title: "" }));
    const outline = await extractOutline(file);
    expect(outline.title).toBe("My Notes One");
  });

  it.runIf(hasPoppler)("marks a text PDF without bookmarks as needs-model with one whole section", async () => {
    const base = tempDir();
    const file = join(base, "text.pdf");
    const text = "This page has plenty of readable text. ".repeat(20);
    writeFileSync(file, buildPdf({ pages: [text, text, text, text], title: "Text PDF" }));
    const outline = await extractOutline(file);
    expect(outline.status).toBe("needs-model");
    expect(outline.sections).toEqual([{ id: "s1", level: 1, title: "整份", from: 1, to: 4 }]);
  });

  it.runIf(hasPoppler)("marks a blank PDF without bookmarks as no-text with one whole section", async () => {
    const base = tempDir();
    const file = join(base, "blank.pdf");
    writeFileSync(file, buildPdf({ pages: ["", ""], title: "Blank PDF" }));
    const outline = await extractOutline(file);
    expect(outline.status).toBe("no-text");
    expect(outline.sections).toEqual([{ id: "s1", level: 1, title: "整份", from: 1, to: 2 }]);
  });

  it("reports the poppler message when the command is missing", async () => {
    const error = Object.assign(new Error("spawn pdftohtml ENOENT"), { code: "ENOENT" });
    await expect(extractOutline("/tmp/a.pdf", fakeExec(error))).rejects.toThrow(
      "没装 poppler（brew install poppler），拆不了 PDF",
    );
  });
});

function buildEpub(base: string, name: string, mode: "nav" | "ncx" | "none"): string {
  const root = join(base, `${name}-src`);
  mkdirSync(join(root, "META-INF"), { recursive: true });
  mkdirSync(join(root, "OEBPS", "text"), { recursive: true });
  writeFileSync(join(root, "mimetype"), "application/epub+zip", "utf8");
  writeFileSync(
    join(root, "META-INF", "container.xml"),
    '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    "utf8",
  );
  const manifest =
    mode === "nav"
      ? '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
      : mode === "ncx"
        ? '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'
        : "";
  writeFileSync(
    join(root, "OEBPS", "content.opf"),
    `<?xml version="1.0"?><package><metadata><dc:title>Epub &amp; Book</dc:title><dc:creator>Eve Writer</dc:creator></metadata><manifest>${manifest}<item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/></manifest></package>`,
    "utf8",
  );
  writeFileSync(join(root, "OEBPS", "text", "ch1.xhtml"), "<html><body><h1>One</h1></body></html>", "utf8");
  writeFileSync(join(root, "OEBPS", "text", "ch2.xhtml"), "<html><body><h1>Two</h1></body></html>", "utf8");
  if (mode === "nav") {
    writeFileSync(
      join(root, "OEBPS", "nav.xhtml"),
      '<html><body><nav epub:type="toc"><ol><li><a href="text/ch1.xhtml">Chapter One</a><ol><li><a href="text/ch1.xhtml#s1">Part A &amp; B</a></li></ol></li><li><a href="text/ch2.xhtml">Chapter Two</a></li></ol></nav></body></html>',
      "utf8",
    );
  }
  if (mode === "ncx") {
    writeFileSync(
      join(root, "OEBPS", "toc.ncx"),
      '<?xml version="1.0"?><ncx><navMap><navPoint id="n1"><navLabel><text>Ncx One</text></navLabel><content src="text/ch1.xhtml"/><navPoint id="n1a"><navLabel><text>Ncx Part</text></navLabel><content src="text/ch1.xhtml"/></navPoint></navPoint><navPoint id="n2"><navLabel><text>Ncx Two</text></navLabel><content src="text/ch2.xhtml"/></navPoint></navMap></ncx>',
      "utf8",
    );
  }
  const epub = join(base, `${name}.epub`);
  execFileSync("zip", ["-q", "-r", epub, "mimetype", "META-INF", "OEBPS"], { cwd: root, stdio: "pipe" });
  return epub;
}

describe("extractOutline epub", () => {
  it.runIf(hasZip && hasUnzip)("reads epub3 nav, title, author and resolved hrefs", async () => {
    const base = tempDir();
    const epub = buildEpub(base, "book3", "nav");
    const outline = await extractOutline(epub);
    expect(outline).toEqual({
      format: "epub",
      title: "Epub & Book",
      author: "Eve Writer",
      status: "ready",
      sections: [
        { id: "s1", level: 1, title: "Chapter One", href: "OEBPS/text/ch1.xhtml" },
        { id: "s2", level: 2, title: "Part A & B", href: "OEBPS/text/ch1.xhtml" },
        { id: "s3", level: 1, title: "Chapter Two", href: "OEBPS/text/ch2.xhtml" },
      ],
    });
  });

  it.runIf(hasZip && hasUnzip)("reads epub2 toc.ncx", async () => {
    const base = tempDir();
    const epub = buildEpub(base, "book2", "ncx");
    const outline = await extractOutline(epub);
    expect(outline.status).toBe("ready");
    expect(outline.sections).toEqual([
      { id: "s1", level: 1, title: "Ncx One", href: "OEBPS/text/ch1.xhtml" },
      { id: "s2", level: 2, title: "Ncx Part", href: "OEBPS/text/ch1.xhtml" },
      { id: "s3", level: 1, title: "Ncx Two", href: "OEBPS/text/ch2.xhtml" },
    ]);
  });

  it.runIf(hasZip && hasUnzip)("marks an epub with no toc as needs-model", async () => {
    const base = tempDir();
    const epub = buildEpub(base, "book0", "none");
    const outline = await extractOutline(epub);
    expect(outline.format).toBe("epub");
    expect(outline.status).toBe("needs-model");
    expect(outline.sections).toEqual([]);
  });
});

