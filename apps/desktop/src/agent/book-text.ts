import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { toPdfRange } from "../shared/book-pages.js";
import type { RunExecFile } from "./tools/run-script.js";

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

  const offset = pdfPage === true ? 0 : (frontmatter.page_offset ?? 0);
  const range = toPdfRange({ from, to }, offset);
  return { pdf: file, first: range.from, last: range.to };
}

export function courseBook(courseText: string): string | null {
  return /\[\[shelf\/([^\]|]+)/.exec(courseText)?.[1] ?? null;
}

export type BookTextResult = { ok: true; text: string; label: string } | { ok: false; reason: string };

export async function bookText(
  vault: string,
  bookSlug: string,
  from: number,
  to: number,
  exec: RunExecFile = execFile,
): Promise<BookTextResult> {
  if (!BOOK_RE.test(bookSlug)) {
    return { ok: false, reason: `书页名不合法：${bookSlug}` };
  }
  let shelf: string;
  try {
    shelf = await readFile(join(vault, "wiki", "shelf", `${bookSlug}.md`), "utf8");
  } catch {
    return { ok: false, reason: `书房里没有 ${bookSlug}：找不到书页 wiki/shelf/${bookSlug}.md` };
  }
  let range: BookPagesRange;
  try {
    range = bookPagesPlan(parseShelfFrontmatter(shelf), { book: bookSlug, from, to });
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
  const output = await runPdf(exec, join(vault, range.pdf), range.first, range.last);
  if (!output.ok) {
    return { ok: false, reason: `读不了原书 PDF：${output.text.trim() || "pdftotext 没有输出"}` };
  }
  return { ok: true, text: output.text, label: `《${bookSlug}》书内 pp.${from}–${to}` };
}

export interface PdfOutput {
  ok: boolean;
  text: string;
}

export function runPdf(exec: RunExecFile, pdfPath: string, first: number, last: number): Promise<PdfOutput> {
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
