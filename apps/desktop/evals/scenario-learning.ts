import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { outcomeOk, summarize, type CheckResult, type RunLike } from "./checks.js";
import {
  noAfterReadLine,
  pointsBoxCountWithin,
  replyNotEndingWithQuestion,
  turnReplyText,
} from "./checks-learning.js";
import { hasTodayPointsBox, mismatchPageUnchanged, questionCalloutsWithin } from "./checks-reply.js";
import { shiftCourseToToday, type EvalEnv } from "./harness.js";
import {
  COURSE_SLUG,
  doneLessonIds,
  firstUnlearnedLesson,
  readCourse,
  scheduleRows,
  type ScenarioOutcome,
} from "./scenarios.js";

export const LEARNING_SETTINGS = { points: "few", recall: false };

function desktopPath(env: EvalEnv): string {
  return join(env.home, "desktop.json");
}

export function prepareLearningSettings(env: EvalEnv): void {
  const file = desktopPath(env);
  let base: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      base = parsed as Record<string, unknown>;
    }
  } catch {
    base = {};
  }
  writeFileSync(file, `${JSON.stringify({ ...base, learning: { ...LEARNING_SETTINGS } }, null, 2)}\n`);
}

function shiftChangesSchedule(course: string, today: string): boolean {
  const done = doneLessonIds(course);
  return scheduleRows(course).some((row) => !done.has(row.id) && row.date < today);
}

export function prepareLearningScenario(env: EvalEnv): string {
  shiftCourseToToday(env, COURSE_SLUG);
  const before = readCourse(env);
  const lesson = firstUnlearnedLesson(before);
  if (!lesson) throw new Error("排期里没有未学的课次");
  if (lesson.date !== env.today) {
    throw new Error(`第一个没学的课次 ${lesson.id} 排在 ${lesson.date}，不是今天 ${env.today}`);
  }
  prepareLearningSettings(env);
  return before;
}

export function checkLearningOpen(env: EvalEnv, before: string, run: RunLike): ScenarioOutcome {
  const summary = summarize([run]);
  const reply = turnReplyText(run);
  const after = readCourse(env);
  const checks: CheckResult[] = [
    outcomeOk(summary, 1),
    hasTodayPointsBox(reply),
    pointsBoxCountWithin(reply, 3, 5),
    questionCalloutsWithin(reply, 0),
    replyNotEndingWithQuestion(reply),
    noAfterReadLine(reply),
    mismatchPageUnchanged(before, after, shiftChangesSchedule(before, env.today)),
  ];
  return { checks, summary };
}
