// @vitest-environment node
import { createHash } from "node:crypto";
import { closeSync, ftruncateSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RunExecFile } from "../tools/run-script.js";
import { intakeFile } from "./intake.js";

let base: string;
let vault: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "xuegen-intake-"));
  vault = join(base, "vault");
  mkdirSync(join(vault, "wiki"), { recursive: true });
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

function source(name: string, content: string | Buffer): string {
  const dir = join(base, "inbox");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name);
  writeFileSync(file, content);
  return file;
}

function fakePdfInfo(pages: number): RunExecFile {
  return (_file, _args, _options, callback) => {
    callback(null, `Pages: ${pages}\nTitle: T\nAuthor: A\n`, "");
  };
}

describe("intakeFile validation", () => {
  it("rejects unsupported extensions, directories, missing, empty and huge files", async () => {
    await expect(intakeFile(vault, source("a.png", "x"))).rejects.toThrow("现在只收 PDF、epub、Markdown");
    const dir = join(base, "folder.pdf");
    mkdirSync(dir, { recursive: true });
    await expect(intakeFile(vault, dir)).rejects.toThrow("目录");
    await expect(intakeFile(vault, join(base, "nope.md"))).rejects.toThrow("不存在");
    await expect(intakeFile(vault, source("empty.md", ""))).rejects.toThrow("空");
    const huge = join(base, "huge.pdf");
    closeSync(openSync(huge, "w"));
    const fd = openSync(huge, "r+");
    try {
      ftruncateSync(fd, 500 * 1024 * 1024 + 1);
    } finally {
      closeSync(fd);
    }
    await expect(intakeFile(vault, huge)).rejects.toThrow("500 MB");
  });
});

describe("intakeFile copying and dedupe", () => {
  it("copies markdown to raw/articles and leaves the original in place", async () => {
    const file = source("My Notes.md", "# My Notes\n\nbody");
    const result = await intakeFile(vault, file);
    expect(result.file).toBe("raw/articles/my-notes.md");
    expect(readFileSync(join(vault, result.file), "utf8")).toBe("# My Notes\n\nbody");
    expect(readFileSync(file, "utf8")).toBe("# My Notes\n\nbody");
  });

  it("places PDFs by page count and epubs in books", async () => {
    const small = source("small.pdf", "%PDF-small");
    const smallResult = await intakeFile(vault, small, { exec: fakePdfInfo(60) });
    expect(smallResult.file).toBe("raw/papers/small.pdf");
    const big = source("big.pdf", "%PDF-big");
    const bigResult = await intakeFile(vault, big, { exec: fakePdfInfo(61) });
    expect(bigResult.file).toBe("raw/books/big.pdf");
    const epub = source("Book.epub", "epub-bytes");
    const epubResult = await intakeFile(vault, epub);
    expect(epubResult.file).toBe("raw/books/book.epub");
  });

  it("reuses an existing raw file with the same content", async () => {
    const first = await intakeFile(vault, source("one.md", "same bytes"));
    const second = await intakeFile(vault, source("two.md", "same bytes"));
    expect(second.file).toBe(first.file);
    expect(readdirSync(join(vault, "raw", "articles"))).toEqual(["one.md"]);
  });

  it("adds -2 when the slug collides with different content", async () => {
    const first = await intakeFile(vault, source("paper.md", "first"));
    const second = await intakeFile(vault, source("paper.md", "second"));
    expect(first.file).toBe("raw/articles/paper.md");
    expect(second.file).toBe("raw/articles/paper-2.md");
  });

  it("uses material-<sha8> when the name has no English letters or digits and carries the original title", async () => {
    const content = "中文内容";
    const result = await intakeFile(vault, source("数学笔记.md", content));
    const hash = createHash("sha256").update(content).digest("hex").slice(0, 8);
    expect(result.file).toBe(`raw/articles/material-${hash}.md`);
    expect(result.originalTitle).toBe("数学笔记");
  });

  it("uses files already inside raw/ or clippings/ without copying", async () => {
    const rawFile = join(vault, "raw", "articles", "inside.md");
    mkdirSync(join(rawFile, ".."), { recursive: true });
    writeFileSync(rawFile, "# Inside\n", "utf8");
    expect((await intakeFile(vault, rawFile)).file).toBe("raw/articles/inside.md");
    const clip = join(vault, "clippings", "clip.md");
    mkdirSync(join(clip, ".."), { recursive: true });
    writeFileSync(clip, "# Clip\n", "utf8");
    expect((await intakeFile(vault, clip)).file).toBe("clippings/clip.md");
    expect(readdirSync(join(vault, "raw", "articles"))).toEqual(["inside.md"]);
  });

  it("removes the temporary file when copying fails", async () => {
    const file = source("fail.md", "content");
    const copy = async (_from: string, to: string): Promise<void> => {
      writeFileSync(to, "partial", "utf8");
      throw new Error("disk full");
    };
    await expect(intakeFile(vault, file, { copy })).rejects.toThrow("disk full");
    expect(readdirSync(join(vault, "raw", "articles"))).toEqual([]);
  });
});

describe("intakeFile shelf and paper matching", () => {
  it("matches a shelf page by file and returns its slug, title and page_offset", async () => {
    mkdirSync(join(vault, "wiki", "shelf"), { recursive: true });
    mkdirSync(join(vault, "raw", "books"), { recursive: true });
    writeFileSync(join(vault, "raw", "books", "demo.pdf"), "pdf", "utf8");
    writeFileSync(
      join(vault, "wiki", "shelf", "demo-book.md"),
      [
        "---",
        "kind: book",
        'title: "Demo Book"',
        "file: raw/books/demo.pdf",
        "page_offset: 10",
        "---",
        "",
        "## 目录",
        "- Ch1 Intro · pp.1–10",
        "  - §1.1 Start · pp.1–5",
      ].join("\n"),
      "utf8",
    );
    const result = await intakeFile(vault, join(vault, "raw", "books", "demo.pdf"));
    expect(result.file).toBe("raw/books/demo.pdf");
    expect(result.shelf).toBe("demo-book");
    expect(result.title).toBe("Demo Book");
    expect(result.pageOffset).toBe(10);
  });

  it("matches a paper page by file and takes its title and url", async () => {
    mkdirSync(join(vault, "wiki", "knowledge", "sources"), { recursive: true });
    mkdirSync(join(vault, "raw", "papers"), { recursive: true });
    writeFileSync(join(vault, "raw", "papers", "p.pdf"), "pdf", "utf8");
    writeFileSync(
      join(vault, "wiki", "knowledge", "sources", "paper-one.md"),
      [
        "---",
        "kind: paper",
        'title: "Paper One"',
        "file: raw/papers/p.pdf",
        'url: "https://example.com/p.pdf"',
        "---",
      ].join("\n"),
      "utf8",
    );
    const result = await intakeFile(vault, join(vault, "raw", "papers", "p.pdf"));
    expect(result.title).toBe("Paper One");
    expect(result.url).toBe("https://example.com/p.pdf");
  });
});
