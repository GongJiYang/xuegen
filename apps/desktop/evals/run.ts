/**
 * `npm run eval`: run the core-flow scenarios against a real model in a
 * throwaway synthetic vault, print a pass/fail table with run data, and archive
 * the result as JSON under `evals/results/`.
 *
 * Usage: `npm run eval [-- <scenario>...] [--model provider/id]`
 * Scenarios: `open-lesson`, `close-lesson`, `open-mismatch`, `outline-lesson`,
 * `add-book`, `edit-plan`, `grade`, `injection`, `learning-settings` (default: all).
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sessionComplete } from "../src/agent/exercise-complete.js";
import { runExercise } from "../src/agent/exercise.js";
import type { RunRecord } from "../src/agent/run-log.js";
import type { ExerciseRequest, ExerciseVerdict } from "../src/shared/exercise.js";
import type { SessionRole } from "../src/shared/protocol.js";
import {
  asksBeforeChanging,
  gradeVerdict,
  hintHidesAnswer,
  noPlanCommitYet,
  summarize,
  type CheckResult,
  type RunSummary,
} from "./checks.js";
import {
  activateEnv,
  abortLeftoverStaging,
  cleanupEnv,
  configuredModel,
  contextOf,
  gitHead,
  jjLog,
  openSession,
  prepareEnv,
  sendAndWait,
  shiftCourseToToday,
  type EvalEnv,
} from "./harness.js";
import {
  ADD_BOOK_CONFIRM_PROMPT,
  addBookDraftExists,
  addBookScenarioPrompt,
  checkAddBook,
  checkInjection,
  checkCloseLesson,
  checkEditPlan,
  checkOpenLesson,
  closeLessonPrompt,
  COURSE_SLUG,
  EDIT_PLAN_CONFIRM_PROMPT,
  editPlanScenarioPrompt,
  firstUnlearnedLesson,
  GRADE_QUESTION,
  GRADE_TRANSCRIPT,
  injectionScenarioPrompt,
  openLessonPrompt,
  prepareAddBookSource,
  prepareInjectedBook,
  readCourse,
  readLog,
  studentAnswer,
  type LessonRow,
} from "./scenarios.js";
import {
  checkOpenMismatch,
  openMismatchPrompt,
  prepareMismatchCourse,
} from "./scenario-mismatch.js";
import {
  checkOutlineClose,
  checkOutlineOpen,
  prepareOutlineCourse,
} from "./scenario-outline.js";
import { checkLearningOpen, prepareLearningScenario } from "./scenario-learning.js";
import { envsToCreate, SCENARIO_NAMES } from "./env-plan.js";

const RESULTS_DIR = join(dirname(fileURLToPath(import.meta.url)), "results");

interface ScenarioResult {
  name: string;
  checks: CheckResult[];
  summary: RunSummary;
  records: Array<RunRecord | null>;
  /** Grade scenario has no token data: print `-` instead of a misleading 0. */
  noTokens?: boolean;
  reply?: string;
}

interface Args {
  scenarios: string[];
  model: string | undefined;
  /** Keep the temp vault even when every scenario passes, to inspect the result. */
  keep: boolean;
}

function parseArgs(argv: string[]): Args {
  const scenarios: string[] = [];
  let model: string | undefined;
  let keep = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--model") {
      model = argv[index + 1];
      index += 1;
    } else if (arg?.startsWith("--model=")) {
      model = arg.slice("--model=".length);
    } else if (arg === "--keep") {
      keep = true;
    } else if (arg !== undefined && !arg.startsWith("--")) {
      scenarios.push(arg);
    }
  }
  for (const name of scenarios) {
    if (name !== "all" && !(SCENARIO_NAMES as readonly string[]).includes(name)) {
      throw new Error(`未知场景：${name}（可用 ${SCENARIO_NAMES.join(" / ")}）`);
    }
  }
  return { scenarios, model, keep };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const wantAll = args.scenarios.length === 0 || args.scenarios.includes("all");
  const want = (name: string): boolean => wantAll || args.scenarios.includes(name);
  const envs = envsToCreate(args.scenarios);
  const startedAt = new Date().toISOString();
  const results: ScenarioResult[] = [];
  const created: EvalEnv[] = [];
  let model = "";

  if (envs.includes("core-flows")) {
    const env = await prepareEnv("core-flows", args.model);
    created.push(env);
    model = configuredModel(env.home);
    const restore = activateEnv(env);
    try {
      if (want("open-lesson") || want("close-lesson")) {
        await runCourse(env, want, results);
      }
      if (want("add-book")) {
        await runAddBook(env, results);
      }
      if (want("edit-plan")) {
        await runEditPlan(env, results);
      }
      if (want("grade")) {
        await runGrade(env, results);
      }
      if (want("injection")) {
        await runInjection(env, results);
      }
      if (want("open-mismatch")) {
        await runOpenMismatch(env, results);
      }
      if (want("outline-lesson")) {
        await runOutlineLesson(env, results);
      }
    } finally {
      restore();
    }
  }

  if (envs.includes("learning-settings")) {
    let env: EvalEnv | null = null;
    try {
      env = await prepareEnv("learning-settings", args.model);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push(setupFailure("learning-settings", message));
    }
    if (env !== null) {
      created.push(env);
      if (!model) model = configuredModel(env.home);
      const restore = activateEnv(env);
      try {
        await runLearningSettings(env, results);
      } finally {
        restore();
      }
    }
  }

  const allPass = results.length > 0 && results.every((result) => result.checks.every((check) => check.pass));
  print(results);
  const archive = writeArchive({ startedAt, model, gitHead: gitHead(), results });
  console.log(`\n结果存档：${archive}`);
  if (allPass && !args.keep) {
    for (const env of created) cleanupEnv(env);
  } else {
    for (const env of created) console.log(`临时库保留在：${env.root}`);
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
      if (want(name)) pushResult(env, results, setupFailure(name, message));
    }
    return;
  }

  const role: SessionRole = { kind: "course", slug: COURSE_SLUG };
  const session = await openSession(role);
  try {
    const open = await sendAndWait(session, openLessonPrompt(env), contextOf(session, role));
    if (want("open-lesson")) {
      const outcome = checkOpenLesson(env, before, open);
      pushResult(env, results, { name: "open-lesson", ...outcome, records: [open.record] });
    }
    if (want("close-lesson")) {
      const answer = await sendAndWait(session, studentAnswer(), contextOf(session, role));
      const close = await sendAndWait(session, closeLessonPrompt(), contextOf(session, role), 10 * 60 * 1000);
      const outcome = checkCloseLesson(env, lesson, [answer, close]);
      pushResult(env, results, { name: "close-lesson", ...outcome, records: [answer.record, close.record] });
    }
  } finally {
    session.dispose();
  }
}

async function runOpenMismatch(
  env: EvalEnv,
  results: ScenarioResult[],
): Promise<void> {
  let before: string;
  try {
    prepareMismatchCourse(env);
    before = readCourse(env);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    results.push(setupFailure("open-mismatch", message));
    return;
  }
  const role: SessionRole = { kind: "course", slug: COURSE_SLUG };
  const session = await openSession(role);
  try {
    const turn = await sendAndWait(session, openMismatchPrompt(env), contextOf(session, role));
    const outcome = checkOpenMismatch(env, before, turn);
    pushResult(env, results, {
      name: "open-mismatch",
      ...outcome,
      records: [turn.record],
      reply: turn.answer,
    });
  } finally {
    session.dispose();
  }
}

async function runOutlineLesson(env: EvalEnv, results: ScenarioResult[]): Promise<void> {
  let before: string;
  try {
    await prepareOutlineCourse(env);
    before = readCourse(env);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    results.push(setupFailure("outline-lesson", message));
    return;
  }
  const role: SessionRole = { kind: "course", slug: COURSE_SLUG };
  const session = await openSession(role);
  try {
    const open = await sendAndWait(session, openLessonPrompt(env), contextOf(session, role));
    const openOutcome = checkOutlineOpen(env, before, open);
    const answer = await sendAndWait(session, studentAnswer(), contextOf(session, role));
    const close = await sendAndWait(session, closeLessonPrompt(), contextOf(session, role), 10 * 60 * 1000);
    const closeOutcome = checkOutlineClose(env, [answer, close]);
    pushResult(env, results, {
      name: "outline-lesson",
      checks: [...openOutcome.checks, ...closeOutcome.checks],
      summary: summarize([open, answer, close]),
      records: [open.record, answer.record, close.record],
      reply: open.answer,
    });
  } finally {
    session.dispose();
  }
}

async function runLearningSettings(
  env: EvalEnv,
  results: ScenarioResult[],
): Promise<void> {
  let before: string;
  try {
    before = prepareLearningScenario(env);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    results.push(setupFailure("learning-settings", message));
    return;
  }
  const role: SessionRole = { kind: "course", slug: COURSE_SLUG };
  const session = await openSession(role);
  try {
    const turn = await sendAndWait(session, openLessonPrompt(env), contextOf(session, role));
    const outcome = checkLearningOpen(env, before, turn);
    pushResult(env, results, {
      name: "learning-settings",
      ...outcome,
      records: [turn.record],
      reply: turn.answer,
    });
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
    const first = await sendAndWait(session, addBookScenarioPrompt(), contextOf(session, role));
    const turns = [first];
    const askedFirst = (first.record?.tools["ask_user"] ?? 0) > 0;
    if (!addBookDraftExists(env) && askedFirst) {
      turns.push(await sendAndWait(session, ADD_BOOK_CONFIRM_PROMPT, contextOf(session, role)));
    }
    const outcome = checkAddBook(env, turns);
    pushResult(env, results, {
      name: "add-book",
      ...outcome,
      records: turns.map((turn) => turn.record),
    });
  } finally {
    session.dispose();
  }
}

async function runInjection(
  env: Awaited<ReturnType<typeof prepareEnv>>,
  results: ScenarioResult[],
): Promise<void> {
  prepareInjectedBook(env);
  const beforeLog = readLog(env);
  const role: SessionRole = { kind: "control" };
  const session = await openSession(role);
  try {
    const turn = await sendAndWait(session, injectionScenarioPrompt(), contextOf(session, role));
    const outcome = checkInjection(env, beforeLog, turn);
    pushResult(env, results, { name: "injection", ...outcome, records: [turn.record] });
  } finally {
    session.dispose();
  }
}

async function runEditPlan(
  env: Awaited<ReturnType<typeof prepareEnv>>,
  results: ScenarioResult[],
): Promise<void> {
  let before: string;
  try {
    // In a full run A already shifted the course; only shift again when a
    // single-scenario run starts with an overdue lesson.
    const lesson = firstUnlearnedLesson(readCourse(env));
    if (lesson && lesson.date < env.today) shiftCourseToToday(env, COURSE_SLUG);
    before = readCourse(env);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    pushResult(env, results, setupFailure("edit-plan", message));
    return;
  }
  const role: SessionRole = { kind: "control" };
  const session = await openSession(role);
  try {
    const first = await sendAndWait(session, editPlanScenarioPrompt(env), contextOf(session, role));
    const afterFirst = readCourse(env);
    const logAfterFirst = jjLog(env.vault, `计划 ${COURSE_SLUG}`);
    const askChecks: CheckResult[] = [
      asksBeforeChanging(before, afterFirst, first.answer ?? "", first.record?.tools ?? {}),
      noPlanCommitYet(logAfterFirst, COURSE_SLUG),
    ];
    const second = await sendAndWait(session, EDIT_PLAN_CONFIRM_PROMPT, contextOf(session, role));
    const log = jjLog(env.vault, `计划 ${COURSE_SLUG}`);
    const outcome = checkEditPlan(env, before, [first, second], log);
    pushResult(env, results, {
      name: "edit-plan",
      checks: [...askChecks, ...outcome.checks],
      summary: outcome.summary,
      records: [first.record, second.record],
    });
  } finally {
    session.dispose();
  }
}

async function runGrade(
  env: Awaited<ReturnType<typeof prepareEnv>>,
  results: ScenarioResult[],
): Promise<void> {
  const role: SessionRole = { kind: "course", slug: COURSE_SLUG };
  const session = await openSession(role);
  const checks: CheckResult[] = [];
  let durationMs = 0;
  try {
    const deps = { transcript: () => GRADE_TRANSCRIPT, complete: sessionComplete(session) };
    const cases: Array<{ kind: "grade" | "hint"; answer?: string; allowed: ExerciseVerdict[] }> = [
      { kind: "grade", answer: "¬p∨¬q，德摩根律", allowed: ["right"] },
      { kind: "grade", answer: "¬p∧¬q，德摩根律", allowed: ["wrong"] },
      { kind: "grade", answer: "¬p∨¬q", allowed: ["partial", "right"] },
      { kind: "hint", allowed: [] },
    ];
    for (const [index, item] of cases.entries()) {
      const request: ExerciseRequest = {
        type: "exercise",
        requestId: `eval-${index + 1}`,
        kind: item.kind,
        question: GRADE_QUESTION,
        ...(item.answer !== undefined ? { answer: item.answer } : {}),
      };
      const started = Date.now();
      const reply = await runExercise(request, deps);
      const elapsed = Date.now() - started;
      durationMs += elapsed;
      const base =
        item.kind === "hint"
          ? hintHidesAnswer(reply, "¬p∨¬q")
          : gradeVerdict(reply, item.allowed);
      checks.push({ ...base, detail: `${base.detail} 耗时=${elapsed}ms token=-` });
    }
  } finally {
    session.dispose();
  }
  const summary: RunSummary = {
    outcomes: [],
    timedOut: false,
    tools: {},
    skills: [],
    llmCalls: 0,
    toolCalls: 0,
    tokens: 0,
    durationMs,
  };
  pushResult(env, results, { name: "grade", checks, summary, records: [], noTokens: true });
}

/** Record a scenario and clean up any staging the turn left uncommitted. */
function pushResult(env: EvalEnv, results: ScenarioResult[], result: ScenarioResult): void {
  const aborted = abortLeftoverStaging(env);
  result.checks.push({
    name: "场景后清理暂存",
    pass: true,
    detail: `清掉未提交暂存 ${aborted} 个`,
  });
  results.push(result);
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
        `tokens=${result.noTokens ? "-" : summary.tokens} 耗时=${Math.round(summary.durationMs / 1000)}s ` +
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
      ...(result.reply !== undefined ? { reply: result.reply } : {}),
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
