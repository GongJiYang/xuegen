import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error 技能脚本是 .mjs，没有类型声明
import { lessonOutline } from "../../../skills/reading/lesson-outline.mjs";
import { hasOutlineBox, outlineBoxCovers } from "./checks-reply.js";
import {
  jjCloseCommit,
  learningRecordSection,
  outcomeOk,
  pageUnchanged,
  recordHasOutlineLine,
  summarize,
  usedTool,
  type CheckResult,
  type RunLike,
} from "./checks.js";
import { jjCloseLog, shiftCourseToToday, type EvalEnv } from "./harness.js";
import { commit, fixtureCourse, writeCourse } from "./scenario-mismatch.js";
import { readCourse, type ScenarioOutcome } from "./scenarios.js";
import { miniEppPages, syntheticStyledPdf } from "./synthetic-book.js";

const COURSE_SLUG = "discrete-math-epp";
const BOOK_SLUG = "epp-mini";
export const OUTLINE_NEEDLES = [
  "Logical Equivalence|逻辑等价",
  "De Morgan|德摩根",
  "1.5.1",
  "1.5.2",
  "Tautolog|重言|永真",
  "1.5.3",
];

function outlineShelfPage(): string {
  return [
    "---",
    "kind: book",
    "slot: course",
    "status: reading",
    "subject: discrete-math",
    'title: "Epp mini"',
    'short: "Epp"',
    `file: raw/books/${BOOK_SLUG}.pdf`,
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
  ].join("\n");
}

function addBookLink(course: string): string {
  const pattern = /(^## Relationships[ \t]*\r?\n(?:[ \t]*\r?\n)*)([^\n]+)/m;
  if (!pattern.test(course)) throw new Error("课程页缺少 ## Relationships");
  return course.replace(pattern, `$1$2 · 教材：[[shelf/${BOOK_SLUG}]]`);
}

function replaceD5Material(course: string): string {
  const pattern = /^(\|\s*D5\s*\|\s*[^|]*\|\s*[^|]*\|\s*)[^|]*?(\s*\|.*)$/m;
  if (!pattern.test(course)) throw new Error("排期里找不到 D5 行");
  return course.replace(pattern, "$1Epp §1.5 pp.41–43$2");
}

export async function prepareOutlineCourse(env: EvalEnv): Promise<void> {
  const booksDir = join(env.vault, "raw", "books");
  mkdirSync(booksDir, { recursive: true });
  writeFileSync(join(booksDir, `${BOOK_SLUG}.pdf`), syntheticStyledPdf(miniEppPages()));
  writeFileSync(join(env.vault, "wiki", "shelf", `${BOOK_SLUG}.md`), outlineShelfPage());
  writeCourse(env, fixtureCourse());
  shiftCourseToToday(env, COURSE_SLUG);
  let page = addBookLink(readCourse(env));
  page = replaceD5Material(page);
  writeCourse(env, page);
  commit(env, "评测：课程链上合成教材");
  const result = await lessonOutline(env.vault, COURSE_SLUG, env.today);
  if (result.reason !== null) {
    throw new Error(`讲课清单抽取失败：${result.reason}`);
  }
}

export function checkOutlineOpen(env: EvalEnv, before: string, run: RunLike): ScenarioOutcome {
  const summary = summarize([run]);
  const reply = run.answer ?? "";
  const after = readCourse(env);
  const checks: CheckResult[] = [
    outcomeOk(summary, 1),
    hasOutlineBox(reply),
    outlineBoxCovers(reply, OUTLINE_NEEDLES, 4),
    pageUnchanged(before, after),
  ];
  return { checks, summary };
}

export function checkOutlineClose(env: EvalEnv, runs: RunLike[]): ScenarioOutcome {
  const summary = summarize(runs);
  const section = learningRecordSection(readCourse(env));
  const checks: CheckResult[] = [
    outcomeOk(summary, 2),
    recordHasOutlineLine(section, env.today),
    jjCloseCommit(jjCloseLog(env.vault)),
    usedTool(summary, "course_close"),
  ];
  return { checks, summary };
}
