#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { addDays, completedIds, isValidDate, parseDays, partialLessonIds, readSchedule, shiftSchedule, weekday } from "./course-schedule.mjs";
import { isArchived, listCourses } from "./course-parse.mjs";
import { cycleStartOf } from "./course-cycle.mjs";

const EMPTY = {
  rows: [],
  nextLesson: null,
  todayLesson: null,
  plannedToday: [],
  overdue: [],
  upcoming: null,
  week: null,
  hasSchedule: false,
};

const DAY_MS = 86_400_000;

function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function mondayOf(date) {
  return addDays(date, -((weekday(date) + 6) % 7));
}

export function weekOf(rows, today, { cycleStart = null } = {}) {
  if (!isValidDate(today)) return null;
  const onCycle = isValidDate(cycleStart) && cycleStart <= today;
  const from = onCycle ? addDays(cycleStart, Math.floor(daysBetween(cycleStart, today) / 7) * 7) : mondayOf(today);
  const to = addDays(from, 6);
  const lessons = chronological((rows ?? []).filter((row) => row.kind === "new" && row.date >= from && row.date <= to)).map(
    (row) => ({ id: row.id, content: row.content, done: row.done === true }),
  );
  const doneCount = lessons.filter((lesson) => lesson.done).length;
  const range = lessons.length === 0 ? "本周无课" : lessons.length === 1 ? lessons[0].id : `${lessons[0].id}–${lessons[lessons.length - 1].id}`;
  const cycleWeek = onCycle ? Math.floor(daysBetween(cycleStart, today) / 7) + 1 : null;
  const weekPrefix = cycleWeek === null ? "" : `第 ${cycleWeek} 周 · `;
  const label = `${weekPrefix}${from.slice(5)} ~ ${to.slice(5)} · ${range}`;
  return { from, to, lessons, doneCount, plannedCount: lessons.length, label, cycleWeek };
}

function chronological(rows) {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (a.row.date === b.row.date ? a.index - b.index : a.row.date < b.row.date ? -1 : 1))
    .map((item) => item.row);
}

function byPlannedDate(rows) {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) =>
      a.row.plannedDate === b.row.plannedDate ? a.index - b.index : a.row.plannedDate < b.row.plannedDate ? -1 : 1,
    )
    .map((item) => item.row);
}

function doneSet(done) {
  if (done instanceof Set) return done;
  return new Set(done ?? []);
}

function project(schedule, done, today) {
  const base = schedule.rows;
  if (today === null) return base.map((row) => ({ ...row }));
  const rest = schedule.rest ?? new Set();
  const days = schedule.days ?? parseDays("", rest);
  return shiftSchedule(base, done, today, rest, days, schedule.end ?? null).rows;
}

export function lessonToday(schedule, done, today = null, { partial = new Set(), archived = false, cycleStart = null } = {}) {
  if (!schedule || !Array.isArray(schedule.rows)) return { ...EMPTY };
  const completed = doneSet(done);
  const date = today ?? null;
  const plannedById = new Map(schedule.rows.map((row) => [row.id, row.date]));
  const rows = project(schedule, completed, date).map((row) => ({
    ...row,
    plannedDate: plannedById.get(row.id) ?? row.date,
    done: completed.has(row.id),
  }));
  const week = weekOf(rows, date, { cycleStart });
  if (archived) {
    return { rows, nextLesson: null, todayLesson: null, plannedToday: [], overdue: [], upcoming: null, week, hasSchedule: true };
  }
  const open = chronological(rows.filter((row) => row.kind === "new" && !row.done));
  const ordered = [...open.filter((row) => partial.has(row.id)), ...open.filter((row) => !partial.has(row.id))];
  const nextLesson = ordered[0] ?? null;
  const todayLesson = nextLesson !== null && date !== null && nextLesson.date <= date ? nextLesson : null;
  return {
    rows,
    nextLesson,
    todayLesson,
    plannedToday: chronological(rows.filter((row) => row.kind === "new" && date !== null && row.date === date)),
    overdue: byPlannedDate(
      rows.filter((row) => row.kind === "new" && !row.done && date !== null && row.plannedDate < date),
    ),
    upcoming: ordered[1] ?? null,
    week,
    hasSchedule: true,
  };
}

function localToday() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (["json", "help"].includes(key)) flags[key] = true;
    else {
      flags[key] = argv[i + 1];
      i += 1;
    }
  }
  return { positional, flags };
}

function fail(message) {
  process.stderr.write(`course-today: ${message}\n`);
  process.exit(1);
}

function usage() {
  return [
    "用法：node course-today.mjs <课程页.md> [--today YYYY-MM-DD] [--json]",
    "      node course-today.mjs --vault <库> [--today YYYY-MM-DD] [--json]",
  ].join("\n");
}

export function courseTodayOf(text, today, options = {}) {
  let schedule = null;
  try {
    schedule = readSchedule(text);
  } catch {
    schedule = null;
  }
  const archived = isArchived(text);
  if (!schedule) return { ...EMPTY, rows: [], archived, hasSchedule: false };
  return {
    ...lessonToday(schedule, completedIds(text, { recordsDir: options.recordsDir }), today, {
      partial: partialLessonIds(text, { recordsDir: options.recordsDir }),
      archived,
      cycleStart: options.cycleStart ?? cycleStartOf(options.file ?? null, text, today),
    }),
    archived,
  };
}

async function vaultToday(vault, today, cycleStart = null) {
  const dir = join(vault, "wiki", "courses");
  let courses;
  try {
    courses = await listCourses(dir);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
  const out = [];
  for (const course of courses) {
    const file = join(dir, `${course.slug}.md`);
    const text = await readFile(file, "utf8").catch(() => null);
    if (text === null) continue;
    const result = courseTodayOf(text, today, { cycleStart, file, recordsDir: join(dir, course.slug, "records") });
    out.push({
      slug: course.slug,
      title: course.title,
      hasSchedule: result.hasSchedule,
      archived: result.archived,
      todayLesson: result.todayLesson,
      nextLesson: result.nextLesson,
      upcoming: result.upcoming,
      plannedToday: result.plannedToday,
      overdue: result.overdue,
      week: result.week,
    });
  }
  return out;
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [file] = positional;
  if (flags.help || (flags.vault === undefined && !file)) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const today = flags.today ?? localToday();
  if (!isValidDate(today)) fail(`--today 必须是 YYYY-MM-DD，收到 ${today}`);
  if (flags.vault !== undefined) {
    process.stdout.write(`${JSON.stringify(await vaultToday(flags.vault, today, flags["cycle-start"] ?? null))}\n`);
    return;
  }
  if (!file) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const text = await readFile(file, "utf8").catch(() => fail(`读不到 ${file}`));
  try {
    readSchedule(text);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  const out = courseTodayOf(text, today, { cycleStart: flags["cycle-start"] ?? null, file });
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return;
  }
  if (!out.hasSchedule) {
    process.stdout.write("没有排期标记\n");
    return;
  }
  if (out.archived) {
    process.stdout.write("这门课已停用\n");
    return;
  }
  const lines = [];
  if (out.todayLesson) lines.push(`今天这节：${out.todayLesson.id}  ${out.todayLesson.content}`);
  else if (out.nextLesson) lines.push(`下一节：${out.nextLesson.id}  ${out.nextLesson.date}  ${out.nextLesson.content}`);
  else lines.push("没有未学的新课次");
  if (out.upcoming) lines.push(`下一节：${out.upcoming.id}  ${out.upcoming.date}  ${out.upcoming.content}`);
  if (out.week) lines.push(`本周 ${out.week.doneCount}/${out.week.plannedCount}（${out.week.label}）`);
  process.stdout.write(`${lines.join("\n")}\n`);
}

function isMain() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isMain()) {
  main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
}
