// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bookText, courseBook } from "./book-text.js";
import type { RunExecFile } from "./tools/run-script.js";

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

function vaultWith(slug: string, body: string | null): string {
  const vault = mkdtempSync(join(tmpdir(), "xuegen-book-text-"));
  if (body !== null) {
    mkdirSync(join(vault, "wiki", "shelf"), { recursive: true });
    writeFileSync(join(vault, "wiki", "shelf", `${slug}.md`), body, "utf8");
  }
  return vault;
}

const BOOK_PAGE = ["---", "kind: book", "file: raw/books/epp.pdf", "page_offset: 23", "---", "", "正文"].join(
  "\n",
);

describe("courseBook", () => {
  it("returns the first [[shelf/<slug> link in the course page", () => {
    const text = "科目：[[subjects/math]]\n主书：[[shelf/epp|离散数学]]\n另见 [[shelf/other]]";
    expect(courseBook(text)).toBe("epp");
  });

  it("returns null when there is no shelf link", () => {
    expect(courseBook("没有链书的课程页")).toBeNull();
  });
});

describe("bookText", () => {
  it("reads by 书内 page range, applies page_offset and returns a label", async () => {
    const vault = vaultWith("epp", BOOK_PAGE);
    try {
      const exec = fakeExec({ stdout: "原书文字\n" });
      const result = await bookText(vault, "epp", 264, 265, exec);
      expect(result).toEqual({
        ok: true,
        text: "原书文字\n",
        label: "《epp》书内 pp.264–265",
      });
      expect(exec.calls[0]?.file).toBe("pdftotext");
      expect(exec.calls[0]?.args).toEqual([
        "-layout",
        "-f",
        "287",
        "-l",
        "288",
        join(vault, "raw/books/epp.pdf"),
        "-",
      ]);
    } finally {
      rmSync(vault, { recursive: true, force: true });
    }
  });

  it("fails in Chinese when the shelf page is missing", async () => {
    const vault = vaultWith("epp", null);
    try {
      const exec = fakeExec({ stdout: "不该出现" });
      const result = await bookText(vault, "epp", 1, 2, exec);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toContain("找不到书页");
      expect(exec.calls).toEqual([]);
    } finally {
      rmSync(vault, { recursive: true, force: true });
    }
  });

  it("fails in Chinese when there is no PDF or the range is over 10 pages", async () => {
    const vault = vaultWith(
      "epub-book",
      ["---", "file: raw/books/epp.epub", "page_offset: 0", "---"].join("\n"),
    );
    const noFile = vaultWith("no-file", ["---", "kind: book", "---"].join("\n"));
    try {
      const epub = await bookText(vault, "epub-book", 1, 2, fakeExec({ stdout: "" }));
      expect(epub.ok).toBe(false);
      if (!epub.ok) expect(epub.reason).toContain("epub");
      const missing = await bookText(noFile, "no-file", 1, 2, fakeExec({ stdout: "" }));
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.reason).toContain("file");
      const tooMany = await bookText(noFile, "no-file", 1, 11, fakeExec({ stdout: "" }));
      expect(tooMany.ok).toBe(false);
      if (!tooMany.ok) expect(tooMany.reason).toContain("最多读 10 页");
    } finally {
      rmSync(vault, { recursive: true, force: true });
      rmSync(noFile, { recursive: true, force: true });
    }
  });

  it("fails in Chinese when pdftotext fails", async () => {
    const vault = vaultWith("epp", BOOK_PAGE);
    try {
      const result = await bookText(
        vault,
        "epp",
        1,
        2,
        fakeExec({ error: new Error("命令不存在"), stderr: "pdftotext: not found" }),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toContain("读不了原书 PDF：pdftotext: not found");
    } finally {
      rmSync(vault, { recursive: true, force: true });
    }
  });

  it("rejects an invalid book slug without reading files", async () => {
    const vault = vaultWith("epp", BOOK_PAGE);
    try {
      const exec = fakeExec({ stdout: "不该出现" });
      const result = await bookText(vault, "../epp", 1, 2, exec);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toContain("书页名不合法");
      expect(exec.calls).toEqual([]);
    } finally {
      rmSync(vault, { recursive: true, force: true });
    }
  });
});
