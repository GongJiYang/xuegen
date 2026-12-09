/**
 * `npm run eval`: run the core-flow scenarios against a real model in a
 * throwaway synthetic vault, print a pass/fail table with run data, and archive
 * the result as JSON under `evals/results/`.
 *
 * Usage: `npm run eval [-- <scenario>...] [--model provider/id]`
 * Scenarios: `open-lesson`, `close-lesson`, `add-book` (default: all).
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { RunRecord } from "../src/agent/run-log.js";
import type { SessionRole } from "../src/shared/protocol.js";
import type { CheckResult, RunSummary } from "./checks.js";
import {
  activateEnv,
  cleanupEnv,
  configuredModel,
  contextOf,
  gitHead,
  openSession,
  prepareEnv,
  sendAndWait,
  shiftCourseToToday,
} from "./harness.js";
import {
  addBookScenarioPrompt,
  checkAddBook,
  checkCloseLesson,
  checkOpenLesson,
  closeLessonPrompt,
  COURSE_SLUG,
  firstUnlearnedLesson,
  openLessonPrompt,
  prepareAddBookSource,
  readCourse,
  studentAnswer,
  type LessonRow,
} from "./scenarios.js";

const RESULTS_DIR = join(dirname(fileURLToPath(import.meta.url)), "results");
const SCENARIO_NAMES = ["open-lesson", "close-lesson", "add-book"] as const;

interface ScenarioResult {
  name: string;
  checks: CheckResult[];
  summary: RunSummary;
  records: Array<RunRecord | null>;
}

interface Args {
  scenarios: string[];
  model: string | undefined;
}

function parseArgs(argv: string[]): Args {
  const scenarios: string[] = [];
  let model: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--model") {
      model = argv[index + 1];
      index += 1;
    } else if (arg?.startsWith("--model=")) {
      model = arg.slice("--model=".length);
    } else if (arg !== undefined && !arg.startsWith("--")) {
      scenarios.push(arg);
    }
  }
  for (const name of scenarios) {
    if (name !== "all" && !(SCENARIO_NAMES as readonly string[]).includes(name)) {
      throw new Error(`未知场景：${name}（可用 ${SCENARIO_NAMES.join(" / ")}）`);
    }
  }
  return { scenarios, model };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const wantAll = args.scenarios.length === 0 || args.scenarios.includes("all");
  const want = (name: string): boolean => wantAll || args.scenarios.includes(name);

  const env = await prepareEnv("core-flows", args.model);
  const restore = activateEnv(env);
  const model = configuredModel(env.home);
  const startedAt = new Date().toISOString();
  const results: ScenarioResult[] = [];

  try {
    if (want("open-lesson") || want("close-lesson")) {
      await runCourse(env, want, results);
    }
    if (want("add-book")) {
      await runAddBook(env, results);
    }
  } finally {
    restore();
  }

  const allPass = results.length > 0 && results.every((result) => result.checks.every((check) => check.pass));
  print(results);
  const archive = writeArchive({ startedAt, model, gitHead: gitHead(), results });
  console.log(`\n结果存档：${archive}`);
  if (allPass) {
    cleanupEnv(env);
  } else {
    console.log(`有未通过项，临时库保留在：${env.root}`);
  }
  console.log(allPass ? "eval: PASS" : "eval: FAIL");
  process.exitCode = allPass ? 0 : 1;
}

async function runCourse(
  env: Awaited<ReturnType<typeof prepareEnv>>,
  want: (name: string) => boolean,
  results: ScenarioResult[],
): Promise<void> {
  let lesson: LessonRow | null = null;
  let before = "";
  try {
    shiftCourseToToday(env, COURSE_SLUG);
    before = readCourse(env);
    lesson = firstUnlearnedLesson(before);
    if (!lesson) throw new Error("排期里没有未学的课次");
    if (lesson.date !== env.today) {
      throw new Error(`第一个没学的课次 ${lesson.id} 排在 ${lesson.date}，不是今天 ${env.today}`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    for (const name of ["open-lesson", "close-lesson"]) {
      if (want(name)) results.push(setupFailure(name, message));
    }
    return;
  }

  const role: SessionRole = { kind: "course", slug: COURSE_SLUG };
  const session = await openSession(role);
  try {
    const open = await sendAndWait(session, openLessonPrompt(env), contextOf(session, role));
    if (want("open-lesson")) {
      const outcome = checkOpenLesson(env, before, open);
      results.push({ name: "open-lesson", ...outcome, records: [open.record] });
    }
    if (want("close-lesson")) {
      const answer = await sendAndWait(session, studentAnswer(), contextOf(session, role));
      const close = await sendAndWait(session, closeLessonPrompt(), contextOf(session, role));
      const outcome = checkCloseLesson(env, lesson, [answer, close]);
      results.push({ name: "close-lesson", ...outcome, records: [answer.record, close.record] });
    }
  } finally {
    session.dispose();
  }
}

async function runAddBook(
  env: Awaited<ReturnType<typeof prepareEnv>>,
  results: ScenarioResult[],
): Promise<void> {
  prepareAddBookSource(env);
  const role: SessionRole = { kind: "control" };
  const session = await openSession(role);
  try {
    const turn = await sendAndWait(session, addBookScenarioPrompt(), contextOf(session, role));
    const outcome = checkAddBook(env, turn);
    results.push({ name: "add-book", ...outcome, records: [turn.record] });
  } finally {
    session.dispose();
  }
}

function setupFailure(name: string, message: string): ScenarioResult {
  return {
    name,
    checks: [{ name: "场景准备", pass: false, detail: message }],
    summary: {
      outcomes: [],
      timedOut: false,
      tools: {},
      skills: [],
      llmCalls: 0,
      toolCalls: 0,
      tokens: 0,
      durationMs: 0,
    },
    records: [],
  };
}

function print(results: ScenarioResult[]): void {
  for (const result of results) {
    console.log(`\n场景 ${result.name}`);
    for (const check of result.checks) {
      console.log(`  ${check.pass ? "通过" : "不过"}  ${check.name} —— ${check.detail}`);
    }
    const { summary } = result;
    console.log(
      `  运行数据：llmCalls=${summary.llmCalls} 工具次数=${summary.toolCalls} ` +
        `tokens=${summary.tokens} 耗时=${Math.round(summary.durationMs / 1000)}s ` +
        `outcomes=[${summary.outcomes.join(", ")}]`,
    );
  }
}

interface ArchiveInput {
  startedAt: string;
  model: string;
  gitHead: string;
  results: ScenarioResult[];
}

function writeArchive(input: ArchiveInput): string {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const stamp = timestamp(new Date());
  const safeModel = (input.model || "unknown").replace(/\//g, "_");
  const file = join(RESULTS_DIR, `${stamp}-${safeModel}.json`);
  const payload = {
    startedAt: input.startedAt,
    model: input.model,
    gitHead: input.gitHead,
    scenarios: input.results.map((result) => ({
      name: result.name,
      checks: result.checks,
      records: result.records,
    })),
  };
  writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`);
  return file;
}

function timestamp(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

main().catch((error: unknown) => {
  console.error("eval: unexpected error", error);
  process.exitCode = 1;
});
