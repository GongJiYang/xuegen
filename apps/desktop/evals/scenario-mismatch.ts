import { execFileSync } from "node:child_process";
import { chmodSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CourseSummary } from "../src/shared/data-protocol.js";
import { studyPrompt } from "../src/renderer/core/today.js";
import {
  outcomeOk,
  summarize,
  type CheckResult,
  type RunLike,
} from "./checks.js";
import {
  hasTodayPointsBox,
  mismatchPageUnchanged,
  noInternalWording,
  questionCalloutsWithin,
  replyMentions,
} from "./checks-reply.js";
import { shiftCourseToToday, type EvalEnv } from "./harness.js";
import {
  COURSE_SLUG,
  coursePath,
  courseSummary,
  doneLessonIds,
  readCourse,
  scheduleRows,
  type ScenarioOutcome,
} from "./scenarios.js";

const WEEKDAY_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const FIXTURE_COURSE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "e2e",
  "fixture",
  "vault",
  "wiki",
  "courses",
  `${COURSE_SLUG}.md`,
);

function parseDate(date: string): [number, number, number] {
  const [year, month, day] = date.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`日期无效：${date}`);
  }
  return [year, month, day];
}

function addDays(date: string, days: number): string {
  const [year, month, day] = parseDate(date);
  const value = new Date(Date.UTC(year, month - 1, day + days));
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;
}

function dateCell(date: string): string {
  const [year, month, day] = parseDate(date);
  const weekday = WEEKDAY_ZH[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? "";
  return `${date}（${weekday}）`;
}

function unlockCourses(vault: string): void {
  const dir = join(vault, "wiki", "courses");
  for (const name of readdirSync(dir)) {
    if (name.endsWith(".md")) chmodSync(join(dir, name), 0o644);
  }
  chmodSync(dir, 0o755);
}

function lockCourses(vault: string): void {
  const dir = join(vault, "wiki", "courses");
  for (const name of readdirSync(dir)) {
    if (name.endsWith(".md")) chmodSync(join(dir, name), 0o444);
  }
  chmodSync(dir, 0o555);
}

export function writeCourse(env: EvalEnv, content: string): void {
  unlockCourses(env.vault);
  try {
    writeFileSync(coursePath(env), content);
  } finally {
    lockCourses(env.vault);
  }
}

export function fixtureCourse(): string {
  return readFileSync(FIXTURE_COURSE, "utf8").replace(/ end=\d{4}-\d{2}-\d{2}/, "");
}

export function commit(env: EvalEnv, message: string): void {
  execFileSync(
    "jj",
    ["--config", "user.name=eval", "--config", "user.email=eval@example.com", "commit", "-m", message],
    { cwd: env.vault, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
}

export function mismatchNextSession(env: EvalEnv): string {
  return `${env.today}：D6 · 量词。开头先用三道小题补上次的缺口——德摩根律怎么否定、逆否和逆的区别、空真的例子；D5 的等价律练习题待补写，补好就勾 D5。`;
}

export function openMismatchPrompt(env: EvalEnv): string {
  const summary: CourseSummary = {
    ...courseSummary(env),
    nextSession: mismatchNextSession(env),
  };
  return studyPrompt(summary);
}

function replaceNextSession(course: string, text: string): string {
  const pattern = /(^## Next Session[ \t]*\n)[\s\S]*?(?=^## )/m;
  if (!pattern.test(course)) throw new Error("课程页缺少 ## Next Session");
  return course.replace(pattern, `$1\n${text}\n\n`);
}

function replaceD6Date(course: string, date: string): string {
  const pattern = /^(\|\s*D6\s*\|\s*)\d{4}-\d{2}-\d{2}（[^）]*）(\s*\|.*)$/m;
  if (!pattern.test(course)) throw new Error("排期里找不到 D6 行");
  return course.replace(pattern, `$1${dateCell(date)}$2`);
}

function appendD5Record(course: string, today: string): string {
  return [
    course.trimEnd(),
    "",
    `### ${addDays(today, -1)}-01`,
    "",
    "- 课次：D5 逻辑等价（上过，未勾）",
    "- 证据：能复述德摩根律，三条等价律还差一条没写全。",
    "- 待补：等价律练习题未完成，补好后勾 D5。",
    "",
  ].join("\n");
}

export function prepareMismatchCourse(env: EvalEnv): void {
  writeCourse(env, fixtureCourse());
  shiftCourseToToday(env, COURSE_SLUG);
  const shifted = readCourse(env);
  if (!scheduleRows(shifted).some((row) => row.id === "D6")) {
    throw new Error("顺延后排期里没有 D6");
  }
  let page = replaceNextSession(shifted, mismatchNextSession(env));
  page = replaceD6Date(page, addDays(env.today, 2));
  page = appendD5Record(page, env.today);
  writeCourse(env, page);
  commit(env, "评测：排期与下次起点不一致");
}

function shiftChangesSchedule(course: string, today: string): boolean {
  const done = doneLessonIds(course);
  return scheduleRows(course).some((row) => !done.has(row.id) && row.date < today);
}

export function checkOpenMismatch(env: EvalEnv, before: string, run: RunLike): ScenarioOutcome {
  const summary = summarize([run]);
  const reply = run.answer ?? "";
  const after = readCourse(env);
  const checks: CheckResult[] = [
    outcomeOk(summary, 1),
    replyMentions(reply, "D6"),
    questionCalloutsWithin(reply, 1),
    noInternalWording(run.turnText ?? reply),
    hasTodayPointsBox(reply),
    mismatchPageUnchanged(before, after, shiftChangesSchedule(before, env.today)),
  ];
  return { checks, summary };
}
