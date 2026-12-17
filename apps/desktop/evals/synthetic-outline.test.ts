import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error 技能脚本是 .mjs，没有类型声明
import { lessonOutline } from "../../../skills/reading/lesson-outline.mjs";
import { miniEppPages, syntheticStyledPdf } from "./synthetic-book.js";

interface OutlineItem {
  page: number;
  kind: string;
  title: string;
  section: string;
}

interface OutlineResult {
  reason: string | null;
  items: OutlineItem[];
}

async function runLessonOutline(vault: string): Promise<OutlineResult> {
  return (await lessonOutline(vault, "x", "2026-11-16", { lesson: "D5" })) as OutlineResult;
}

function hasPdftohtml(): boolean {
  try {
    execFileSync("which", ["pdftohtml"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function makeVault(): string {
  const root = mkdtempSync(join(tmpdir(), "synthetic-outline-"));
  roots.push(root);
  const vault = join(root, "vault");
  mkdirSync(join(vault, "raw", "books"), { recursive: true });
  mkdirSync(join(vault, "wiki", "courses"), { recursive: true });
  mkdirSync(join(vault, "wiki", "shelf"), { recursive: true });
  writeFileSync(join(vault, "raw", "books", "epp-mini.pdf"), syntheticStyledPdf(miniEppPages()));
  writeFileSync(
    join(vault, "wiki", "courses", "x.md"),
    [
      "<!-- xuegen:course-state -->",
      "# 测试课",
      "",
      "## Relationships",
      "",
      "- 科目：[[subjects/discrete-math]] · 教材：[[shelf/epp-mini]]",
      "",
      "## 计划表",
      "",
      "<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki -->",
      "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
      "|---|---|---|---|---|",
      "| D5 | 2026-11-16（周一） | 逻辑等价 | Epp §1.5 pp.41–43 | 能列出三条等价律 |",
      "<!-- xuegen:schedule:end -->",
      "",
      "## Learning Record",
      "",
    ].join("\n"),
  );
  writeFileSync(
    join(vault, "wiki", "shelf", "epp-mini.md"),
    [
      "---",
      "kind: book",
      "slot: course",
      "status: reading",
      "subject: discrete-math",
      'title: "Epp mini"',
      'short: "Epp"',
      "file: raw/books/epp-mini.pdf",
      "page_offset: -40",
      "---",
      "",
      "# Epp mini",
      "",
      "## 目录",
      "",
      "- Ch1 逻辑 · pp.41–43",
      "  - §1.5 逻辑等价 · pp.41–43",
      "",
    ].join("\n"),
  );
  return vault;
}

describe("syntheticStyledPdf", () => {
  it.skipIf(!hasPdftohtml())("lessonOutline 从带字号的合成 PDF 抽出讲课清单（需要 pdftohtml）", async () => {
    const vault = makeVault();
    const result = await runLessonOutline(vault);
    expect(result.reason).toBeNull();
    const titles = result.items.map((item) => item.title);
    const expected = [
      "1.5 Logical Equivalence",
      "De Morgan",
      "Example 1.5.1",
      "Theorem 1.5.2",
      "Tautologies",
      "Example 1.5.3",
      "Exercise Set 1.5",
    ];
    expect(titles).toHaveLength(expected.length);
    expected.forEach((needle, index) => {
      expect(titles[index]).toContain(needle);
    });
    expect(result.items.filter((item) => item.title.includes("1.5.1"))).toHaveLength(1);
    expect(result.items.map((item) => item.page)).toEqual([41, 41, 41, 42, 42, 42, 43]);
  });
});
