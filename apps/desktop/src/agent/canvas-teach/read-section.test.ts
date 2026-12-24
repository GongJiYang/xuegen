// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import type { RunExecFile } from "../tools/run-script.js";
import { readSectionText } from "../canvas/read-section.js";

let base: string | null = null;

afterEach(() => {
  if (base !== null) rmSync(base, { recursive: true, force: true });
  base = null;
});

function tempVault(): string {
  base = mkdtempSync(join(tmpdir(), "xuegen-teach-read-"));
  const vault = join(base, "vault");
  mkdirSync(join(vault, "wiki"), { recursive: true });
  return vault;
}

function material(file: string, format: "pdf" | "md" | "epub", sections: MaterialSection[]): MaterialXuegen {
  return { kind: "material", format, title: "Book", file, status: "ready", pages: 100, sections };
}

describe("readSectionText PDF", () => {
  it("reads PDF pages with page markers and clamps ranges to the section", async () => {
    const vault = tempVault();
    mkdirSync(join(vault, "raw", "books"), { recursive: true });
    const file = join(vault, "raw", "books", "book.pdf");
    writeFileSync(file, "%PDF-1.4", "utf8");
    let seen: readonly string[] = [];
    const exec: RunExecFile = (_cmd, args, _opts, callback) => {
      seen = args;
      callback(null, "p5\fp6\fp7\f", "");
    };
    const section: MaterialSection = { id: "s1", level: 1, title: "第一节", from: 5, to: 10 };
    const text = await readSectionText(
      vault,
      material("raw/books/book.pdf", "pdf", [section]),
      section,
      { from: 1, to: 7 },
      exec,
    );
    expect(seen).toEqual(["-layout", "-f", "5", "-l", "7", file, "-"]);
    expect(text).toContain("【第 5 页】\np5");
    expect(text).toContain("【第 6 页】\np6");
    expect(text).toContain("【第 7 页】\np7");
  });

  it("rejects sections longer than 40 pages", async () => {
    const vault = tempVault();
    const section: MaterialSection = { id: "s1", level: 1, title: "长节", from: 1, to: 41 };
    await expect(
      readSectionText(vault, material("raw/books/book.pdf", "pdf", [section]), section),
    ).rejects.toThrow("这一节太长了（41 页），点里面更小的小节讲");
  });

  it("reports empty text and caps at 60000 characters", async () => {
    const vault = tempVault();
    mkdirSync(join(vault, "raw", "books"), { recursive: true });
    writeFileSync(join(vault, "raw", "books", "book.pdf"), "%PDF-1.4", "utf8");
    const section: MaterialSection = { id: "s1", level: 1, title: "节", from: 1, to: 2 };
    const empty: RunExecFile = (_cmd, _args, _opts, callback) => callback(null, "\f\f", "");
    await expect(
      readSectionText(vault, material("raw/books/book.pdf", "pdf", [section]), section, undefined, empty),
    ).rejects.toThrow("这几页读不出文字");
    const long: RunExecFile = (_cmd, _args, _opts, callback) => callback(null, `${"字".repeat(70000)}\f`, "");
    const text = await readSectionText(
      vault,
      material("raw/books/book.pdf", "pdf", [section]),
      section,
      undefined,
      long,
    );
    expect(text.length).toBeLessThanOrEqual(60000);
  });
});

describe("readSectionText Markdown", () => {
  it("slices by line range, clamps to the section and marks every 20 lines", async () => {
    const vault = tempVault();
    mkdirSync(join(vault, "raw", "articles"), { recursive: true });
    writeFileSync(join(vault, "raw", "articles", "a.md"), "l1\nl2\nl3\nl4", "utf8");
    const section: MaterialSection = { id: "s1", level: 1, title: "节", from: 2, to: 3 };
    const text = await readSectionText(vault, material("raw/articles/a.md", "md", [section]), section, {
      from: 1,
      to: 4,
    });
    expect(text).toBe("【第 2 行】\nl2\nl3");
  });

  it("marks line numbers at the start and every 20 lines after", async () => {
    const vault = tempVault();
    mkdirSync(join(vault, "raw", "articles"), { recursive: true });
    const lines = Array.from({ length: 45 }, (_, index) => `l${index + 1}`);
    writeFileSync(join(vault, "raw", "articles", "a.md"), lines.join("\n"), "utf8");
    const section: MaterialSection = { id: "s1", level: 1, title: "节", from: 1, to: 45 };
    const text = await readSectionText(vault, material("raw/articles/a.md", "md", [section]), section);
    expect(text).toContain("【第 1 行】\nl1");
    expect(text).toContain("【第 21 行】\nl21");
    expect(text).toContain("【第 41 行】\nl41");
    expect(text).not.toContain("【第 2 行】");
  });
});

describe("readSectionText epub", () => {
  it("splits a shared file by anchor and falls back to the whole file", async () => {
    const vault = tempVault();
    const html = [
      '<h2 id="sec1">One</h2><p>first text</p>',
      '<h2 id="sec2">Two</h2><p>second text</p>',
      '<h2 id="sec3">Three</h2><p>third text</p>',
    ].join("");
    const exec: RunExecFile = (_cmd, args, _opts, callback) => {
      expect(args[0]).toBe("-p");
      callback(null, html, "");
    };
    const sections: MaterialSection[] = [
      { id: "s1", level: 1, title: "One", href: "OEBPS/ch.xhtml#sec1" },
      { id: "s2", level: 1, title: "Two", href: "OEBPS/ch.xhtml#sec2" },
      { id: "s3", level: 1, title: "Three", href: "OEBPS/ch.xhtml#sec3" },
    ];
    const m = material("raw/books/b.epub", "epub", sections);
    const second = await readSectionText(vault, m, sections[1]!, undefined, exec);
    expect(second).not.toContain("【第");
    expect(second).toContain("second text");
    expect(second).not.toContain("first text");
    expect(second).not.toContain("third text");
    const missing: MaterialSection = { id: "s4", level: 1, title: "Missing", href: "OEBPS/ch.xhtml#nope" };
    const whole = await readSectionText(vault, m, missing, undefined, exec);
    expect(whole).toContain("first text");
    expect(whole).toContain("second text");
    expect(whole).toContain("third text");
  });
});
