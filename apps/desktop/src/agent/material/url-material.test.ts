// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunExecFile } from "../tools/run-script.js";
import { createCanvas, readCanvas } from "../canvas-store.js";
import { addMaterial } from "./add.js";

let base: string;
let vault: string;

const publicLookup = () => Promise.resolve(["93.184.216.34"]);

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "xuegen-url-material-"));
  vault = join(base, "vault");
  mkdirSync(join(vault, "wiki"), { recursive: true });
  mkdirSync(join(vault, "raw", "articles"), { recursive: true });
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

function longHtml(title: string): string {
  const paragraph = "This article has enough readable body text to be stored as a material. ".repeat(5);
  return `<html><head><title>${title}</title></head><body><article><h1>${title}</h1><p>${paragraph}</p></article></body></html>`;
}

async function newCanvas(): Promise<string> {
  return createCanvas(
    vault,
    { title: "", subject: null, today: "2026-12-22", now: "2026-12-22T00:00:00.000Z" },
    join(base, "home"),
  ).id;
}

describe("canvas.addMaterial with a URL", () => {
  it("fetches a web page into raw/articles, writes title/url/date and reuses the same URL in the canvas", async () => {
    const id = await newCanvas();
    const fetchMock = vi.fn(async () =>
      new Response(longHtml("Example Article"), { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
    );
    const options = {
      url: { fetch: fetchMock as unknown as typeof fetch, lookup: publicLookup },
      now: "2026-12-22T10:00:00.000Z",
    };
    const first = await addMaterial(vault, { kind: "canvas.addMaterial", id, source: { url: "https://example.com/post" }, x: 1, y: 2 }, options);
    expect(first).toMatchObject({ status: "ready", reused: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const doc = readCanvas(vault, id);
    const node = doc.nodes[0];
    expect(node?.xuegen).toMatchObject({ kind: "material", format: "md", url: "https://example.com/post", title: "Example Article" });
    const file = String(node?.xuegen.file);
    expect(file).toMatch(/^raw\/articles\/.+\.md$/);
    const content = readFileSync(join(vault, file), "utf8");
    expect(content.startsWith("# Example Article")).toBe(true);
    expect(content.match(/^# Example Article$/gm)).toHaveLength(1);
    expect(content).toContain("原网址：https://example.com/post");
    expect(content).toContain("抓取日期：2026-12-22");
    expect(content).toContain("enough readable body text");
    const second = await addMaterial(vault, { kind: "canvas.addMaterial", id, source: { url: "https://example.com/post" }, x: 3, y: 4 }, options);
    expect(second).toEqual({ nodeId: first.nodeId, status: "ready", reused: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses a page with less than 200 characters of body and stores nothing", async () => {
    const id = await newCanvas();
    const fetchMock = vi.fn(async () =>
      new Response("<html><head><title>Login</title></head><body><article><p>Please log in to read this article.</p></article></body></html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );
    await expect(
      addMaterial(
        vault,
        { kind: "canvas.addMaterial", id, source: { url: "https://example.com/login" }, x: 0, y: 0 },
        { url: { fetch: fetchMock as unknown as typeof fetch, lookup: publicLookup }, now: "2026-12-22T10:00:00.000Z" },
      ),
    ).rejects.toThrow("这个网页读不出正文，可能要登录");
    expect(readCanvas(vault, id).nodes).toHaveLength(0);
    expect(readdirSync(join(vault, "raw", "articles"))).toEqual([]);
  });

  it("stores a PDF response as a temporary file and feeds it to intakeFile, setting the source url", async () => {
    const id = await newCanvas();
    const fetchMock = vi.fn(async () =>
      new Response(Buffer.from("%PDF-1.4 fake pdf"), {
        status: 200,
        headers: { "content-type": "application/pdf" },
      }),
    );
    const exec: RunExecFile = (command, _args, _options, callback) => {
      if (command === "pdfinfo") {
        callback(null, "Pages: 2\nTitle: Paper Title\nAuthor: Ann\n", "");
        return;
      }
      if (command === "pdftohtml") {
        callback(null, "<pdf2xml></pdf2xml>", "");
        return;
      }
      callback(null, "This PDF page has enough readable text to need a model split. ".repeat(10), "");
    };
    const result = await addMaterial(
      vault,
      { kind: "canvas.addMaterial", id, source: { url: "https://example.com/paper.pdf" }, x: 5, y: 6 },
      { exec, url: { fetch: fetchMock as unknown as typeof fetch, lookup: publicLookup }, now: "2026-12-22T10:00:00.000Z" },
    );
    expect(result).toMatchObject({ status: "needs-model", reused: false });
    const node = readCanvas(vault, id).nodes[0];
    expect(node?.xuegen).toMatchObject({
      kind: "material",
      format: "pdf",
      url: "https://example.com/paper.pdf",
      title: "Paper Title",
      status: "needs-model",
    });
    expect(String(node?.xuegen.file)).toMatch(/^raw\/papers\/.+\.pdf$/);
    expect(readFileSync(join(vault, String(node?.xuegen.file)), "utf8")).toBe("%PDF-1.4 fake pdf");
  });


  it("uses the found title from the source for the node while keeping file naming from the page", async () => {
    const id = await newCanvas();
    const fetchMock = vi.fn(async () =>
      new Response(longHtml("Example Article"), { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
    );
    await addMaterial(
      vault,
      {
        kind: "canvas.addMaterial",
        id,
        source: { url: "https://example.com/post", title: "  Found   Title 1 . Introduction  " },
        x: 1,
        y: 2,
      },
      { url: { fetch: fetchMock as unknown as typeof fetch, lookup: publicLookup }, now: "2026-12-22T10:00:00.000Z" },
    );
    const node = readCanvas(vault, id).nodes[0];
    expect(node?.xuegen).toMatchObject({
      kind: "material",
      format: "md",
      url: "https://example.com/post",
      title: "Found Title 1. Introduction",
      file: "raw/articles/example-article.md",
    });
    const content = readFileSync(join(vault, String(node?.xuegen.file)), "utf8");
    expect(content.startsWith("# Example Article")).toBe(true);
  });

  it("uses the found title for a PDF from a URL instead of guessing from its pages", async () => {
    const id = await newCanvas();
    const fetchMock = vi.fn(async () =>
      new Response(Buffer.from("%PDF-1.4 fake pdf"), {
        status: 200,
        headers: { "content-type": "application/pdf" },
      }),
    );
    const exec: RunExecFile = (command, _args, _options, callback) => {
      if (command === "pdfinfo") {
        callback(null, "Pages: 2\nTitle: Guessed Bad Title\nAuthor: Ann\n", "");
        return;
      }
      if (command === "pdftohtml") {
        callback(null, "<pdf2xml></pdf2xml>", "");
        return;
      }
      callback(null, "This PDF page has enough readable text to need a model split. ".repeat(10), "");
    };
    await addMaterial(
      vault,
      {
        kind: "canvas.addMaterial",
        id,
        source: { url: "https://example.com/paper.pdf", title: "Attention Is All You Need" },
        x: 5,
        y: 6,
      },
      { exec, url: { fetch: fetchMock as unknown as typeof fetch, lookup: publicLookup }, now: "2026-12-22T10:00:00.000Z" },
    );
    const node = readCanvas(vault, id).nodes[0];
    expect(node?.xuegen).toMatchObject({
      kind: "material",
      format: "pdf",
      url: "https://example.com/paper.pdf",
      title: "Attention Is All You Need",
      file: "raw/papers/paper.pdf",
    });
  });

  it("rejects private hosts before calling fetch", async () => {
    const id = await newCanvas();
    const fetchMock = vi.fn();
    await expect(
      addMaterial(
        vault,
        { kind: "canvas.addMaterial", id, source: { url: "https://internal.example.com/a" }, x: 0, y: 0 },
        {
          url: { fetch: fetchMock as unknown as typeof fetch, lookup: () => Promise.resolve(["192.168.1.20"]) },
        },
      ),
    ).rejects.toThrow("这个网址不能放");
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(
      addMaterial(vault, { kind: "canvas.addMaterial", id, source: { url: "ftp://example.com/a" }, x: 0, y: 0 }),
    ).rejects.toThrow("这个网址不能放");
  });
});
