// @vitest-environment node
/**
 * `book_pages`（`tools/book-pages-tool.ts`，#193 1/2）。
 *
 * 三道检查分开测：
 *
 * - `parseShelfFrontmatter` 只读 `file` / `page_offset`，不引第三方库。
 * - `bookPagesPlan` 是纯函数：书内页码按 `page_offset` 换算成 PDF 页码，限制一次
 *   ≤ 10 页，拒绝 epub / 越界路径。
 * - `execute` 注入假 `execFile`（不 spawn pdftotext、不依赖磁盘上的 PDF），验证
 *   输出前面那行表头、失败时 `isError`，以及书页不存在时报中文错。
 *
 * 为什么这个工具存在：模型过去自己拼 `pdftotext`（最近 10 天 84 次），还要自己
 * 从书页 frontmatter 找 `file`、算 `page_offset`；这些确定性的换算放进代码。
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import {
  bookPagesPlan,
  createBookPagesExtension,
  parseShelfFrontmatter,
} from "./book-pages-tool.js";
import type { RunExecFile } from "./run-script.js";

type PlanParams = Parameters<typeof bookPagesPlan>[1];

describe("parseShelfFrontmatter — 只认 file 与 page_offset", () => {
  it("取 file 和 page_offset，别的字段忽略", () => {
    const text = [
      "---",
      "kind: book",
      "file: raw/books/epp.pdf",
      "page_offset: 23",
      "title: 离散数学",
      "---",
      "",
      "正文",
    ].join("\n");
    expect(parseShelfFrontmatter(text)).toEqual({ file: "raw/books/epp.pdf", page_offset: 23 });
  });

  it("没有 frontmatter 或字段时返回 null", () => {
    expect(parseShelfFrontmatter("没有 frontmatter")).toEqual({ file: null, page_offset: null });
    expect(parseShelfFrontmatter(["---", "kind: book", "---"].join("\n"))).toEqual({
      file: null,
      page_offset: null,
    });
  });

  it("page_offset 不是数字时当 0 处理（null），不抛错", () => {
    const text = ["---", "file: raw/books/epp.pdf", "page_offset: 未知", "---"].join("\n");
    expect(parseShelfFrontmatter(text)).toEqual({ file: "raw/books/epp.pdf", page_offset: null });
  });
});

describe("bookPagesPlan — 页码换算与限制", () => {
  const frontmatter = { file: "raw/books/epp.pdf", page_offset: 23 };

  it("书内 7–12 + offset 23 → PDF 30–35", () => {
    expect(bookPagesPlan(frontmatter, { book: "epp", from: 7, to: 12 })).toEqual({
      pdf: "raw/books/epp.pdf",
      first: 30,
      last: 35,
    });
  });

  it("pdfPage: true 时 from/to 就是 PDF 页码，不加偏移", () => {
    expect(bookPagesPlan(frontmatter, { book: "epp", from: 30, to: 35, pdfPage: true })).toEqual({
      pdf: "raw/books/epp.pdf",
      first: 30,
      last: 35,
    });
  });

  it("没有 page_offset 时按 0 处理", () => {
    expect(bookPagesPlan({ file: "raw/books/epp.pdf", page_offset: null }, { book: "epp", from: 1, to: 3 })).toEqual({
      pdf: "raw/books/epp.pdf",
      first: 1,
      last: 3,
    });
  });

  it("一次 11 页时抛中文错（一次最多 10 页）", () => {
    expect(() => bookPagesPlan(frontmatter, { book: "epp", from: 1, to: 11 })).toThrow(/最多读 10 页/);
  });

  it("to 小于 from 或页数不为整数时抛中文错", () => {
    expect(() => bookPagesPlan(frontmatter, { book: "epp", from: 5, to: 4 })).toThrow(/from.*to/);
    expect(() => bookPagesPlan(frontmatter, { book: "epp", from: 1.5, to: 3 })).toThrow(/整数/);
    expect(() => bookPagesPlan(frontmatter, { book: "epp", from: 1 })).toThrow(/to/);
    expect(() => bookPagesPlan(frontmatter, { book: "epp", to: 3 })).toThrow(/from/);
  });

  it("file 是 epub 时提示用 unzip 按章节读", () => {
    expect(() =>
      bookPagesPlan({ file: "raw/books/epp.epub", page_offset: 0 }, { book: "epp", from: 1, to: 3 }),
    ).toThrow(/epub/);
    expect(() =>
      bookPagesPlan({ file: "raw/books/epp.epub", page_offset: 0 }, { book: "epp", from: 1, to: 3 }),
    ).toThrow(/unzip/);
  });

  it("file 不以 raw/ 开头或含 .. 时抛错", () => {
    expect(() =>
      bookPagesPlan({ file: "books/epp.pdf", page_offset: 0 }, { book: "epp", from: 1, to: 3 }),
    ).toThrow(/raw\//);
    expect(() =>
      bookPagesPlan({ file: "raw/../epp.pdf", page_offset: 0 }, { book: "epp", from: 1, to: 3 }),
    ).toThrow(/\.\./);
  });

  it("没有 file 时抛错", () => {
    expect(() => bookPagesPlan({ file: null, page_offset: 0 }, { book: "epp", from: 1, to: 3 })).toThrow(/file/);
  });
});

/** 假 `execFile`：记录调用，回放一个固定的结果。 */
function fakeExec(outcome: {
  error?: Error | null;
  stdout?: string;
  stderr?: string;
}): RunExecFile & { calls: { file: string; args: readonly string[] }[] } {
  const calls: { file: string; args: readonly string[] }[] = [];
  const run: RunExecFile = (file, args, _options, callback) => {
    calls.push({ file, args });
    callback(outcome.error ?? null, outcome.stdout ?? "", outcome.stderr ?? "");
  };
  return Object.assign(run, { calls });
}

/** 临时 vault：`wiki/shelf/<slug>.md` 写 frontmatter；传 null 表示没有书页。 */
function vaultWithBook(slug: string, body: string | null): string {
  const vault = mkdtempSync(join(tmpdir(), "xuegen-book-pages-"));
  if (body !== null) {
    mkdirSync(join(vault, "wiki", "shelf"), { recursive: true });
    writeFileSync(join(vault, "wiki", "shelf", `${slug}.md`), body, "utf8");
  }
  return vault;
}

function homeWithVault(vault: string): string {
  const home = mkdtempSync(join(tmpdir(), "xuegen-book-home-"));
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  return home;
}

interface CapturedTool {
  execute(
    toolCallId: string,
    params: PlanParams,
    signal?: AbortSignal,
    onUpdate?: undefined,
    ctx?: unknown,
  ): Promise<AgentToolResult<undefined>>;
}

async function tool(exec: RunExecFile, home: string): Promise<CapturedTool> {
  let captured: CapturedTool | null = null;
  const factory = createBookPagesExtension({ home, execFile: exec });
  await factory({
    registerTool(definition: unknown) {
      captured = definition as CapturedTool;
    },
    on() {
      return () => {};
    },
  } as unknown as Parameters<typeof factory>[0]);
  if (captured === null) throw new Error("book_pages was not registered");
  return captured;
}

const BOOK_PAGE = ["---", "kind: book", "file: raw/books/epp.pdf", "page_offset: 23", "---", "", "正文"].join("\n");

describe("book_pages — execute 跑 pdftotext 并把输出交回模型", () => {
  it("书内 7–12：pdftotext 收 -f 30 -l 35，正文前加一行表头", async () => {
    const vault = vaultWithBook("epp", BOOK_PAGE);
    const home = homeWithVault(vault);
    try {
      const exec = fakeExec({ stdout: "第一页\n第二页\n" });
      const result = await (await tool(exec, home)).execute("1", { book: "epp", from: 7, to: 12 });
      expect(result.isError).toBeUndefined();
      expect(result.content[0]).toEqual({
        type: "text",
        text: "《epp》书内 p.7–12（PDF 第 30–35 页）\n第一页\n第二页\n",
      });
      const [call] = exec.calls;
      expect(call?.file).toBe("pdftotext");
      expect(call?.args).toEqual(["-layout", "-f", "30", "-l", "35", join(vault, "raw/books/epp.pdf"), "-"]);
    } finally {
      rmSync(vault, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("pdfPage: true 时 -f/-l 用传进来的 PDF 页码", async () => {
    const vault = vaultWithBook("epp", BOOK_PAGE);
    const home = homeWithVault(vault);
    try {
      const exec = fakeExec({ stdout: "正文\n" });
      await (await tool(exec, home)).execute("2", { book: "epp", from: 30, to: 35, pdfPage: true });
      expect(exec.calls[0]?.args).toEqual([
        "-layout",
        "-f",
        "30",
        "-l",
        "35",
        join(vault, "raw/books/epp.pdf"),
        "-",
      ]);
    } finally {
      rmSync(vault, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("pdftotext 失败时 isError，带原始错误", async () => {
    const vault = vaultWithBook("epp", BOOK_PAGE);
    const home = homeWithVault(vault);
    try {
      const exec = fakeExec({ error: new Error("pdftotext: command not found") });
      const result = await (await tool(exec, home)).execute("3", { book: "epp", from: 7, to: 12 });
      expect(result.isError).toBe(true);
      expect(result.content[0]).toEqual({ type: "text", text: "pdftotext: command not found" });
    } finally {
      rmSync(vault, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("书页不存在时抛中文错，不跑 pdftotext", async () => {
    const vault = vaultWithBook("epp", null);
    const home = homeWithVault(vault);
    try {
      const exec = fakeExec({ stdout: "不该出现" });
      await expect((await tool(exec, home)).execute("4", { book: "missing", from: 1, to: 3 })).rejects.toThrow(
        /书房里没有 missing/,
      );
      expect(exec.calls).toEqual([]);
    } finally {
      rmSync(vault, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("book slug 不合法时抛中文错", async () => {
    const vault = vaultWithBook("epp", BOOK_PAGE);
    const home = homeWithVault(vault);
    try {
      const exec = fakeExec({ stdout: "不该出现" });
      await expect((await tool(exec, home)).execute("5", { book: "../epp", from: 1, to: 3 })).rejects.toThrow(
        /book/,
      );
      expect(exec.calls).toEqual([]);
    } finally {
      rmSync(vault, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("没有库时抛中文错", async () => {
    const home = mkdtempSync(join(tmpdir(), "xuegen-book-home-"));
    try {
      const exec = fakeExec({ stdout: "不该出现" });
      await expect((await tool(exec, home)).execute("6", { book: "epp", from: 1, to: 3 })).rejects.toThrow(
        /读不到库的位置/,
      );
      expect(exec.calls).toEqual([]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
