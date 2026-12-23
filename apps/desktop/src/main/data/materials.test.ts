// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import type { MaterialChoice } from "../../shared/material.js";
import { buildPdf } from "../../agent/material/pdf-fixture.js";
import { handleDataRequest } from "./handler.js";
import { writesVault } from "./vault-notify.js";

function hasCommand(command: string, args: string[]): boolean {
  try {
    execFileSync(command, args, { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

const hasPoppler = hasCommand("pdftohtml", ["-v"]) && hasCommand("pdfinfo", ["-v"]) && hasCommand("pdftotext", ["-v"]);

let base: string;
let home: string;
let vault: string;
const originalHome = process.env.XUEGEN_HOME;
const originalToday = process.env.XUEGEN_TODAY;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "xuegen-material-channel-"));
  home = join(base, "home");
  vault = join(base, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(vault, "wiki"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  process.env.XUEGEN_HOME = home;
  process.env.XUEGEN_TODAY = "2026-12-22";
});

afterEach(() => {
  process.env.XUEGEN_HOME = originalHome;
  if (originalToday === undefined) delete process.env.XUEGEN_TODAY;
  else process.env.XUEGEN_TODAY = originalToday;
  rmSync(base, { recursive: true, force: true });
});

function touch(relative: string, content: string | Buffer): string {
  const file = join(vault, relative);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, content);
  return file;
}

async function createCanvas(title: string): Promise<string> {
  const result = await handleDataRequest({ kind: "canvas.create", title, subject: null });
  if (!result.ok) throw new Error(result.error);
  return (result.data as { id: string }).id;
}

async function readDoc(id: string): Promise<CanvasDoc> {
  const result = await handleDataRequest({ kind: "canvas.read", id });
  if (!result.ok) throw new Error(result.error);
  return result.data as CanvasDoc;
}

describe("canvas.addMaterial and material.choices", () => {
  it("adds a markdown material, sets an empty canvas title, and reuses the node", async () => {
    const id = await createCanvas("");
    const outside = join(base, "My Notes.md");
    writeFileSync(outside, "# My Notes\n\n## Part A\nbody\n## Part B\nmore", "utf8");
    const first = await handleDataRequest({
      kind: "canvas.addMaterial",
      id,
      source: { path: outside },
      x: 10,
      y: 20,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const data = first.data as { nodeId: string; status: string; reused: boolean };
    expect(data.status).toBe("ready");
    expect(data.reused).toBe(false);
    const doc = await readDoc(id);
    expect(doc.xuegen.title).toBe("My Notes");
    expect(doc.nodes).toHaveLength(1);
    const node = doc.nodes[0] as CanvasDocNode;
    expect(node.id).toBe(data.nodeId);
    expect(node.type).toBe("text");
    expect(node.width).toBe(320);
    expect(node.x).toBe(10);
    expect(node.y).toBe(20);
    expect(node.text).toContain("# My Notes");
    expect(node.xuegen).toMatchObject({
      kind: "material",
      format: "md",
      title: "My Notes",
      file: "raw/articles/my-notes.md",
      status: "ready",
      sections: [
        { id: "s1", level: 1, title: "My Notes", from: 1, to: 2 },
        { id: "s2", level: 2, title: "Part A", from: 3, to: 4 },
        { id: "s3", level: 2, title: "Part B", from: 5, to: 6 },
      ],
    });
    const second = await handleDataRequest({
      kind: "canvas.addMaterial",
      id,
      source: { path: outside },
      x: 50,
      y: 60,
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.data).toEqual({ nodeId: data.nodeId, status: "ready", reused: true });
    expect((await readDoc(id)).nodes).toHaveLength(1);
  });

  it("uses the original file name as title when a Chinese name is stored as material-hash", async () => {
    const id = await createCanvas("");
    const outside = join(base, "中文资料.md");
    writeFileSync(outside, "正文第一行\n正文第二行", "utf8");
    const result = await handleDataRequest({
      kind: "canvas.addMaterial",
      id,
      source: { path: outside },
      x: 10,
      y: 20,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const doc = await readDoc(id);
    expect(doc.nodes[0]?.xuegen).toMatchObject({ kind: "material", title: "中文资料" });
    expect(doc.xuegen.title).toBe("中文资料");
  });

  it("uses the first # heading over the original name when an existing material- file has the same content", async () => {
    const id = await createCanvas("");
    const existing = touch("raw/articles/material-deadbeef.md", "# Old Heading\n\nsame body");
    const outside = join(base, "新来的名字.md");
    writeFileSync(outside, readFileSync(existing, "utf8"), "utf8");
    const result = await handleDataRequest({
      kind: "canvas.addMaterial",
      id,
      source: { path: outside },
      x: 0,
      y: 0,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const doc = await readDoc(id);
    expect(doc.nodes[0]?.xuegen).toMatchObject({ title: "Old Heading", file: "raw/articles/material-deadbeef.md" });
  });

  it("uses the first # heading in a markdown file instead of its Chinese file name", async () => {
    const id = await createCanvas("");
    const outside = join(base, "惰性.md");
    writeFileSync(outside, "# 惰性求值笔记\n\n正文", "utf8");
    const result = await handleDataRequest({
      kind: "canvas.addMaterial",
      id,
      source: { path: outside },
      x: 0,
      y: 0,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const doc = await readDoc(id);
    expect(doc.nodes[0]?.xuegen).toMatchObject({ title: "惰性求值笔记" });
    expect(doc.xuegen.title).toBe("惰性求值笔记");
  });

  it("rounds coordinates before writing the canvas file", async () => {
    const id = await createCanvas("");
    const file = touch("raw/articles/round.md", "# Round\nbody");
    const result = await handleDataRequest({
      kind: "canvas.addMaterial",
      id,
      source: { file: "raw/articles/round.md" },
      x: 12.7,
      y: -3.2,
    });
    expect(result.ok).toBe(true);
    const doc = await readDoc(id);
    expect(doc.nodes[0]).toMatchObject({ x: 13, y: -3 });
    expect(readFileSync(file, "utf8")).toBe("# Round\nbody");
  });

  it("uses the whole title up to 80 characters with a word-boundary ellipsis", async () => {
    const id = await createCanvas("");
    const title =
      "Understanding Distributed Systems and Consensus Protocols in Modern Computer Networks with Fault Tolerance";
    const file = touch("raw/articles/long-title.md", `# ${title}\nbody`);
    const result = await handleDataRequest({
      kind: "canvas.addMaterial",
      id,
      source: { file: "raw/articles/long-title.md" },
      x: 0,
      y: 0,
    });
    expect(result.ok).toBe(true);
    const doc = await readDoc(id);
    const canvasTitle = doc.xuegen.title;
    expect(Array.from(canvasTitle).length).toBeLessThanOrEqual(80);
    expect(canvasTitle.endsWith("…")).toBe(true);
    expect(title.startsWith(canvasTitle.slice(0, -1))).toBe(true);
    expect(title.charAt(canvasTitle.length - 1)).toBe(" ");
    expect(readFileSync(file, "utf8")).toBe(`# ${title}\nbody`);
  });

  it("keeps a non-empty canvas title", async () => {
    const id = await createCanvas("Keep Me");
    const file = touch("raw/articles/a.md", "# Other Title\nbody");
    const result = await handleDataRequest({
      kind: "canvas.addMaterial",
      id,
      source: { file: "raw/articles/a.md" },
      x: 0,
      y: 0,
    });
    expect(result.ok).toBe(true);
    expect((await readDoc(id)).xuegen.title).toBe("Keep Me");
    expect(readFileSync(file, "utf8")).toBe("# Other Title\nbody");
  });

  it.runIf(hasPoppler)("uses the shelf toc with page_offset when a PDF has no bookmarks", async () => {
    const id = await createCanvas("");
    const pdf = buildPdf({ pages: Array.from({ length: 30 }, () => ""), title: "Demo PDF" });
    touch("raw/books/demo.pdf", pdf);
    touch(
      "wiki/shelf/demo-book.md",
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
        "  - §1.2 More · pp.6–10",
        "- Ch2 Next · pp.11–20",
      ].join("\n"),
    );
    const result = await handleDataRequest({
      kind: "canvas.addMaterial",
      id,
      source: { shelf: "demo-book" },
      x: 0,
      y: 0,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect((result.data as { status: string }).status).toBe("ready");
    const doc = await readDoc(id);
    expect(doc.xuegen.title).toBe("Demo Book");
    expect(doc.nodes[0]?.xuegen).toMatchObject({
      kind: "material",
      format: "pdf",
      title: "Demo Book",
      file: "raw/books/demo.pdf",
      shelf: "demo-book",
      pages: 30,
      status: "ready",
      sections: [
        { id: "s1", level: 1, title: "Ch1 Intro", from: 11, to: 20 },
        { id: "s2", level: 2, title: "§1.1 Start", from: 11, to: 15 },
        { id: "s3", level: 2, title: "§1.2 More", from: 16, to: 20 },
        { id: "s4", level: 1, title: "Ch2 Next", from: 21, to: 30 },
      ],
    });
  });

  it("lists books (including missing files), papers with files, and unregistered raw files", async () => {
    touch("raw/books/a.pdf", "pdf");
    touch("raw/papers/p.pdf", "pdf");
    touch("raw/articles/unreg.md", "# Unreg\n");
    touch("wiki/subjects/math.md", "# 数学\n\n## Materials\n");
    touch(
      "wiki/shelf/book-a.md",
      [
        "---",
        "kind: book",
        'title: "Book A"',
        "subject: math",
        "file: raw/books/a.pdf",
        "---",
      ].join("\n"),
    );
    touch(
      "wiki/shelf/book-missing.md",
      ["---", "kind: book", 'title: "Missing Book"', "subject: physics", "file: raw/books/gone.pdf", "---"].join("\n"),
    );
    touch(
      "wiki/knowledge/sources/paper-one.md",
      [
        "---",
        "kind: paper",
        'title: "Paper One"',
        'authors: "Ann"',
        'year: "2020"',
        "file: raw/papers/p.pdf",
        'url: "https://example.com/p.pdf"',
        "---",
      ].join("\n"),
    );
    const result = await handleDataRequest({ kind: "material.choices" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const choices = result.data as MaterialChoice[];
    const book = choices.find((item) => item.kind === "book" && "shelf" in item.source && item.source.shelf === "book-a");
    expect(book).toMatchObject({ kind: "book", title: "Book A", source: { shelf: "book-a" }, subtitle: "数学" });
    expect(book?.subtitle).not.toContain("有文件");
    expect(book?.subtitle).not.toContain("未分科目");
    expect(book?.missing).toBeUndefined();
    const missing = choices.find((item) => item.kind === "book" && "shelf" in item.source && item.source.shelf === "book-missing");
    expect(missing).toMatchObject({ kind: "book", title: "Missing Book", missing: true, source: { shelf: "book-missing" } });
    const paper = choices.find((item) => item.kind === "paper");
    expect(paper).toMatchObject({ kind: "paper", title: "Paper One", source: { file: "raw/papers/p.pdf" } });
    const files = choices.filter((item) => item.kind === "file");
    expect(files.map((item) => item.source)).toEqual([{ file: "raw/articles/unreg.md" }]);
  });

  it("omits the subject subtitle when a book has no subject", async () => {
    touch("raw/books/none.pdf", "pdf");
    touch(
      "wiki/shelf/no-subject.md",
      ["---", "kind: book", 'title: "No Subject"', "file: raw/books/none.pdf", "---"].join("\n"),
    );
    const result = await handleDataRequest({ kind: "material.choices" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const book = (result.data as MaterialChoice[]).find((item) => item.kind === "book" && "shelf" in item.source && item.source.shelf === "no-subject");
    expect(book?.subtitle).toBe("");
    expect(book?.subtitle).not.toContain("未分科目");
  });

  it("caps unregistered raw files at 200, newest first", async () => {
    for (let index = 0; index < 205; index += 1) {
      const file = touch(`raw/articles/f${String(index).padStart(3, "0")}.md`, `# F${index}\n`);
      utimesSync(file, 1000 + index, 1000 + index);
    }
    const result = await handleDataRequest({ kind: "material.choices" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const files = (result.data as MaterialChoice[]).filter((item) => item.kind === "file");
    expect(files).toHaveLength(200);
    expect(files[0]?.source).toEqual({ file: "raw/articles/f204.md" });
    expect(files.at(-1)?.source).toEqual({ file: "raw/articles/f005.md" });
  });

  it("marks canvas.addMaterial as a vault write and material.choices as a read", () => {
    expect(writesVault("canvas.addMaterial")).toBe(true);
    expect(writesVault("material.choices")).toBe(false);
    expect(writesVault("material.open")).toBe(false);
  });
});
