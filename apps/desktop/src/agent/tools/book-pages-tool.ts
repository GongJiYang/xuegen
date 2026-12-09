/**
 * `book_pages`: read a PDF's original text by page range (#193 1/2).
 *
 * Why it exists: the model used to assemble `pdftotext` itself (84 calls in the
 * last 10 days per the run log), opening the shelf page to find `file` and
 * `page_offset` and doing the page arithmetic by hand. This tool owns that
 * arithmetic: the model passes the book slug and 书内 pages, and the tool turns
 * them into PDF pages using the shelf page's `page_offset`. It caps a call at 10
 * pages, the same rule the guard enforces on `bash`-run pdftotext.
 *
 * Who may call it: every role — it only reads (`guard/roles.ts`); domain
 * sessions need it to read book pages while answering.
 *
 * Pi values stay behind a dynamic import: `session.ts` applies the environment
 * isolation before Pi loads, so `Type` is fetched inside the factory.
 */

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { AgentToolResult, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import { readVaultRoot } from "../guard/facts.js";
import type { RunExecFile } from "./run-script.js";

export interface BookPagesToolOptions {
  /** `XUEGEN_HOME`; `wiki.json` inside it names the vault. */
  home: string;
  /** Injectable for tests: the pdftotext spawn. Defaults to `node:child_process`'s. */
  execFile?: RunExecFile;
}

const BOOK_RE = /^[a-z0-9][a-z0-9-]*$/;
const MAX_PAGES = 10;
const PDF_PROBE_TIMEOUT_MS = 60_000;
const PDF_PROBE_MAX_BUFFER = 4 * 1024 * 1024;

export interface ShelfFrontmatter {
  file: string | null;
  page_offset: number | null;
}

export interface BookPagesParams {
  book?: string | undefined;
  from?: number | undefined;
  to?: number | undefined;
  pdfPage?: boolean | undefined;
}

export interface BookPagesRange {
  pdf: string;
  first: number;
  last: number;
}

/**
 * Read just `file` and `page_offset` from a shelf page's YAML frontmatter.
 *
 * A full YAML parser would pull in a dependency for two scalar fields; the
 * shelf pages only ever write these as bare `key: value` lines.
 */
export function parseShelfFrontmatter(text: string): ShelfFrontmatter {
  const match = /^---\n([\s\S]*?)\n---/.exec(text);
  if (match === null) return { file: null, page_offset: null };
  const body = match[1] ?? "";
  const fileLine = /^file:\s*(.+)$/m.exec(body);
  const offsetLine = /^page_offset:\s*(.+)$/m.exec(body);
  const file = fileLine ? fileLine[1]?.trim().replace(/^["']|["']$/g, "") || null : null;
  const offset = offsetLine ? Number.parseInt(offsetLine[1]?.trim() ?? "", 10) : Number.NaN;
  return { file, page_offset: Number.isFinite(offset) ? offset : null };
}

/**
 * Turn 书内 pages into the PDF range pdftotext needs.
 *
 * `pdfPage: true` means the caller already gave PDF pages, so no offset is
 * applied. Every malformed input throws in Chinese, telling the model exactly
 * which field to fix.
 */
export function bookPagesPlan(frontmatter: ShelfFrontmatter, params: BookPagesParams): BookPagesRange {
  const { from, to, pdfPage } = params;
  if (typeof from !== "number" || !Number.isInteger(from)) {
    throw new Error("book_pages 缺少 from：书内起页，必须是整数。");
  }
  if (typeof to !== "number" || !Number.isInteger(to)) {
    throw new Error("book_pages 缺少 to：书内止页，必须是整数。");
  }
  if (from > to) {
    throw new Error(`book_pages 的 from 不能大于 to：from ${from}，to ${to}。`);
  }
  const count = to - from + 1;
  if (count > MAX_PAGES) {
    throw new Error(`book_pages 一次最多读 10 页：from ${from} 到 to ${to} 共 ${count} 页，分几次读。`);
  }

  const file = frontmatter.file;
  if (file === null) {
    throw new Error("书页缺 file：frontmatter 里要有 PDF 的库内路径（raw/…）。");
  }
  if (file.toLowerCase().endsWith(".epub")) {
    throw new Error(`《${params.book ?? ""}》是 epub，用 bash 的 unzip 按章节读。`);
  }
  if (!file.endsWith(".pdf")) {
    throw new Error("book_pages 只读 PDF：书页的 file 要以 .pdf 结尾。");
  }
  if (!file.startsWith("raw/")) {
    throw new Error(`书页的 file 必须以 raw/ 开头：${file}。`);
  }
  if (file.includes("..")) {
    throw new Error(`书页的 file 不能含 ..：${file}。`);
  }

  const offset = pdfPage === true ? 0 : frontmatter.page_offset ?? 0;
  return { pdf: file, first: from + offset, last: to + offset };
}

/**
 * The extension factory. Registered in `session.ts`; the guard lets every role
 * call it.
 */
export function createBookPagesExtension(options: BookPagesToolOptions): ExtensionFactory {
  const exec: RunExecFile = options.execFile ?? execFile;
  return async (pi) => {
    const { Type } = await import("typebox");
    pi.registerTool({
      name: "book_pages",
      label: "读原书",
      description:
        "按页读书房里一本书的 PDF 原文（只读，一次最多 10 页）。页码默认是书内页码，工具按书页的 page_offset 换算成 PDF 页码。代替 bash 跑 pdftotext。",
      parameters: Type.Object({
        book: Type.String({ description: "书房书页 slug，如 epp（小写字母、数字、连字符）" }),
        from: Type.Integer({ description: "书内起页（pdfPage 为 true 时是 PDF 页码）" }),
        to: Type.Integer({ description: "书内止页（pdfPage 为 true 时是 PDF 页码）" }),
        pdfPage: Type.Optional(Type.Boolean({ description: "true 时 from/to 当 PDF 页码，不加偏移" })),
      }),
      async execute(_toolCallId, params): Promise<AgentToolResult<undefined>> {
        const vault = readVaultRoot(options.home);
        if (vault === null) {
          throw new Error("读不到库的位置（wiki.json 缺失或没有 root）；先选好库再读原书。");
        }
        const book = params.book;
        if (typeof book !== "string" || !BOOK_RE.test(book)) {
          throw new Error("book_pages 的 book 不合法：用书房书页 slug（小写字母、数字、连字符），如 epp。");
        }
        let text: string;
        try {
          text = await readFile(join(vault, "wiki", "shelf", `${book}.md`), "utf8");
        } catch {
          throw new Error(`书房里没有 ${book}：先确认书页 slug（wiki/shelf/<slug>.md）。`);
        }
        const range = bookPagesPlan(parseShelfFrontmatter(text), { ...params, book });
        const output = await runPdf(exec, join(vault, range.pdf), range.first, range.last);
        if (!output.ok) {
          return {
            content: [{ type: "text", text: output.text }],
            details: undefined,
            isError: true,
          };
        }
        const header = `《${book}》书内 p.${params.from}–${params.to}（PDF 第 ${range.first}–${range.last} 页）`;
        return { content: [{ type: "text", text: `${header}\n${output.text}` }], details: undefined };
      },
    });
  };
}

interface PdfOutput {
  ok: boolean;
  text: string;
}

/** Run pdftotext and hand back its text, or the original error on failure. */
function runPdf(exec: RunExecFile, pdfPath: string, first: number, last: number): Promise<PdfOutput> {
  return new Promise((resolvePromise) => {
    exec(
      "pdftotext",
      ["-layout", "-f", String(first), "-l", String(last), pdfPath, "-"],
      {
        env: process.env,
        timeout: PDF_PROBE_TIMEOUT_MS,
        maxBuffer: PDF_PROBE_MAX_BUFFER,
      },
      (error, stdout, stderr) =>
        resolvePromise({
          ok: error === null,
          text: error === null ? stdout : stderr || stdout || error.message,
        }),
    );
  });
}
