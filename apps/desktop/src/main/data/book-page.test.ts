// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { RunExecFile } from "../../agent/tools/run-script.js";
import { isDataRequest } from "../../shared/data-protocol.js";
import { bookPageText } from "./book-page.js";

function fakeExec(outcome: { error?: Error | null; stdout?: string; stderr?: string }): RunExecFile & {
  calls: { file: string; args: readonly string[] }[];
} {
  const calls: { file: string; args: readonly string[] }[] = [];
  const run: RunExecFile = (file, args, _options, callback) => {
    calls.push({ file, args });
    callback(outcome.error ?? null, outcome.stdout ?? "", outcome.stderr ?? "");
  };
  return Object.assign(run, { calls });
}

const BOOK_PAGE = [
  "---",
  "kind: book",
  "file: raw/books/x.pdf",
  "page_offset: 23",
  "---",
  "",
  "# Epp",
].join("\n");

function vaultWith(course: string | null): string {
  const vault = mkdtempSync(join(tmpdir(), "xuegen-book-page-"));
  mkdirSync(join(vault, "wiki", "courses"), { recursive: true });
  mkdirSync(join(vault, "wiki", "shelf"), { recursive: true });
  if (course !== null) {
    writeFileSync(join(vault, "wiki", "courses", "demo.md"), course, "utf8");
  }
  writeFileSync(join(vault, "wiki", "shelf", "epp-mini.md"), BOOK_PAGE, "utf8");
  return vault;
}

describe("bookPageText", () => {
  it("reads the linked book's pages and returns label and text", async () => {
    const vault = vaultWith("主书：[[shelf/epp-mini|离散数学]]\n");
    try {
      const exec = fakeExec({ stdout: "原书文字\n" });
      const result = await bookPageText(vault, "demo", 264, 265, exec);
      expect(result).toEqual({
        ok: true,
        data: {
          book: "epp-mini",
          from: 264,
          to: 265,
          label: "《epp-mini》书内 pp.264–265",
          text: "原书文字\n",
        },
      });
      expect(exec.calls[0]?.file).toBe("pdftotext");
      expect(exec.calls[0]?.args).toEqual([
        "-layout",
        "-f",
        "287",
        "-l",
        "288",
        join(vault, "raw/books/x.pdf"),
        "-",
      ]);
    } finally {
      rmSync(vault, { recursive: true, force: true });
    }
  });

  it("fails in Chinese when the course page is missing", async () => {
    const vault = vaultWith(null);
    try {
      const exec = fakeExec({ stdout: "不该出现" });
      const result = await bookPageText(vault, "demo", 1, 2, exec);
      expect(result).toEqual({ ok: false, code: "invalid-request", error: "找不到这门课" });
      expect(exec.calls).toEqual([]);
    } finally {
      rmSync(vault, { recursive: true, force: true });
    }
  });

  it("fails in Chinese when the course links no book", async () => {
    const vault = vaultWith("没有链书的课程页\n");
    try {
      const exec = fakeExec({ stdout: "不该出现" });
      const result = await bookPageText(vault, "demo", 1, 2, exec);
      expect(result).toEqual({ ok: false, code: "invalid-request", error: "这门课没有链书" });
      expect(exec.calls).toEqual([]);
    } finally {
      rmSync(vault, { recursive: true, force: true });
    }
  });

  it("rejects more than 10 pages in the guard and in the book reader", async () => {
    const vault = vaultWith("[[shelf/epp-mini]]\n");
    try {
      expect(isDataRequest({ kind: "shelf.pageText", course: "demo", from: 1, to: 11 })).toBe(false);
      const exec = fakeExec({ stdout: "不该出现" });
      const result = await bookPageText(vault, "demo", 1, 11, exec);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("最多读 10 页");
      expect(exec.calls).toEqual([]);
    } finally {
      rmSync(vault, { recursive: true, force: true });
    }
  });
});
