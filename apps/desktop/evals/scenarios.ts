/**
 * The three core-flow eval scenarios: open a lesson, close it, add a book.
 *
 * The prompts are imported from the same pure functions the interface uses, so
 * the eval sends exactly what a user's click sends. Checks live in checks.ts and
 * take file contents; this file only reads the temp vault and composes them.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CourseSummary } from "../src/shared/data-protocol.js";
import { studyPrompt } from "../src/renderer/core/today.js";
import { strings } from "../src/renderer/core/strings.js";
import { withActionMarker } from "../src/renderer/core/chat/action-marker.js";
import { addBookPrompt } from "../src/renderer/core/board/control-prompts.js";
import {
  classifyCompletion,
  draftCheckExit,
  draftOnly,
  hasTodayRecordHeading,
  jjCloseCommit,
  learningRecordSection,
  outcomeOk,
  pageUnchanged,
  promptMentions,
  summarize,
  usedSkill,
  usedTool,
  type CheckResult,
  type RunLike,
  type RunSummary,
} from "./checks.js";
import type { EvalEnv } from "./harness.js";
import { draftCheck, jjCloseLog } from "./harness.js";
import { concreteMathematicsPages, syntheticPdf } from "./synthetic-book.js";

export const COURSE_SLUG = "discrete-math-epp";
export const LESSON_ID = "D5";
export const LESSON_TITLE = "逻辑等价";
export const BOOK_SLUG = "concrete-math";

export interface ScenarioOutcome {
  checks: CheckResult[];
  summary: RunSummary;
}

/** The course page's absolute path inside the temp vault. */
export function coursePath(env: EvalEnv): string {
  return join(env.vault, "wiki", "courses", `${COURSE_SLUG}.md`);
}

/** A `CourseSummary` good enough for `studyPrompt` (title, next session, file). */
export function courseSummary(env: EvalEnv): CourseSummary {
  return {
    slug: COURSE_SLUG,
    title: "离散数学（Epp, 5th ed）",
    weekLabel: "W3 · 逻辑与证明",
    week: { done: 0, total: 3, tasks: [] },
    overall: { done: 0, total: 3 },
    lastRecord: { date: "2026-11-11", seq: "01" },
    nextSession: "先补 D5 逻辑等价，再进入 D6 量词；读完在书页记一行读书记录。",
    styleHint: null,
    archived: false,
    archivedOn: null,
    file: coursePath(env),
  };
}

/** The exact message the 今日卡's 「开课 →」 sends. */
export function openLessonPrompt(env: EvalEnv): string {
  return studyPrompt(courseSummary(env));
}

/** What the learner types to show understanding before 收课. */
export function studentAnswer(): string {
  return [
    "逻辑等价我懂了：¬(p∧q) ≡ ¬p∨¬q，¬(p∨q) ≡ ¬p∧¬q，p→q ≡ ¬p∨q。",
    "各举一例：",
    "- ¬(p∧q)：p=真、q=假时，左边 ¬(真∧假)=真；右边 ¬真∨¬假=假∨真=真。",
    "- ¬(p∨q)：p=假、q=假时，左边 ¬(假∨假)=真；右边 ¬假∧¬假=真∧真=真。",
    "- p→q：p=真、q=假时，左边 真→假=假；右边 ¬真∨假=假∨假=假。",
  ].join("\n");
}

/** The exact `/收课` command effect. */
export function closeLessonPrompt(): string {
  return withActionMarker(strings.commands.endTodayPrompt, "close");
}

/** The 加书 dialog's request, filled with the simplest legal values. */
export function addBookScenarioPrompt(): string {
  return addBookPrompt({
    title: "Concrete Mathematics",
    slug: BOOK_SLUG,
    mode: "self",
    cards: "off",
    target: null,
  });
}

export interface LessonRow {
  id: string;
  date: string;
  title: string;
}

/** The schedule table rows (id, date, content). */
export function scheduleRows(course: string): LessonRow[] {
  const rows: LessonRow[] = [];
  for (const line of course.split("\n")) {
    const match = /^\|\s*([A-Z]\d+)\s*\|\s*(\d{4}-\d{2}-\d{2})[^|]*\|\s*([^|]*)\|/.exec(line);
    if (match?.[1] && match[2] && match[3] !== undefined) {
      rows.push({ id: match[1], date: match[2], title: match[3].trim() });
    }
  }
  return rows;
}

/** Lesson ids already marked `完成：…` in the Learning Record. */
export function doneLessonIds(course: string): Set<string> {
  const ids = new Set<string>();
  const section = learningRecordSection(course);
  for (const match of section.matchAll(/完成[:：]\s*([^\n]+)/g)) {
    for (const piece of (match[1] ?? "").split(/[、,，]/)) {
      const token = piece.trim().split(/\s+/)[0];
      if (token) ids.add(token);
    }
  }
  return ids;
}

/**
 * The first lesson not yet done; setup fails the scenario unless it lands on
 * today (the shift would otherwise leave the opening with nothing to teach).
 */
export function firstUnlearnedLesson(course: string): LessonRow | null {
  const done = doneLessonIds(course);
  return scheduleRows(course).find((row) => !done.has(row.id)) ?? null;
}

export function readCourse(env: EvalEnv): string {
  return readFileSync(coursePath(env), "utf8");
}

/** Scenario A checks: settling, the right lesson, an untouched page, course skill. */
export function checkOpenLesson(env: EvalEnv, before: string, run: RunLike): ScenarioOutcome {
  const summary = summarize([run]);
  const after = readCourse(env);
  const checks: CheckResult[] = [
    outcomeOk(summary, 1),
    promptMentions(run.answer ?? "", [LESSON_ID, LESSON_TITLE]),
    pageUnchanged(before, after),
    usedSkill(summary, "course"),
  ];
  return { checks, summary };
}

/** Scenario B checks (two turns on the same session as A). */
export function checkCloseLesson(
  env: EvalEnv,
  lesson: LessonRow,
  runs: RunLike[],
): ScenarioOutcome {
  const summary = summarize(runs);
  const course = readCourse(env);
  const section = learningRecordSection(course);
  const heading = hasTodayRecordHeading(section, env.today);
  const completion = classifyCompletion(section, env.today, lesson.id);
  const checks: CheckResult[] = [
    outcomeOk(summary, 2),
    heading,
    {
      name: `记录写了 ${lesson.id} 的结果`,
      pass: completion.kind !== "none",
      detail: completion.detail,
    },
    jjCloseCommit(jjCloseLog(env.vault)),
    usedTool(summary, "course_close"),
  ];
  return { checks, summary };
}

/**
 * Put a small source book in the temp vault so 加书 has a real table of contents
 * to read. The repo fixture stays untouched; only the throwaway copy changes.
 */
export function prepareAddBookSource(env: EvalEnv): void {
  const dir = join(env.vault, "raw", "books");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${BOOK_SLUG}.pdf`), syntheticPdf(concreteMathematicsPages()));
}

/** Scenario C checks: draft written, real page absent, draft check passes. */
export function checkAddBook(env: EvalEnv, run: RunLike): ScenarioOutcome {
  const summary = summarize([run]);
  const draft = existsSync(join(env.vault, "wiki", "shelf", ".drafts", `${BOOK_SLUG}.md`));
  const final = existsSync(join(env.vault, "wiki", "shelf", `${BOOK_SLUG}.md`));
  const checked = draftCheck(env.vault, BOOK_SLUG);
  const checks: CheckResult[] = [
    outcomeOk(summary, 1),
    draftOnly(draft, final),
    draftCheckExit(checked.code, checked.stderr),
  ];
  return { checks, summary };
}
