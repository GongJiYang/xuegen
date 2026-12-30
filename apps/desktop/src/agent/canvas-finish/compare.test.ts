// @vitest-environment node
import { execFile, execFileSync } from "node:child_process";
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { CanvasFinishRequest } from "../../shared/canvas-finish.js";
import type { CanvasDocNode, CanvasLessonSection } from "../../shared/canvas-doc.js";
import { buildTeachCardNode } from "../../shared/canvas-teach.js";
import type { BackgroundSession, BackgroundSessionInput, CanvasFinishDeps } from "./deps.js";
import { canvasFinishDeps } from "./io.js";
import { runCanvasFinish } from "./run.js";
import { createCanvas, patchCanvas } from "../canvas-store.js";
import {
  createCourseCloseExtension,
  type CourseCloseFinishOptions,
} from "../tools/course-close-tool.js";

vi.setConfig({ testTimeout: 60000 });

const run = promisify(execFile);
const REPO = join(dirname(new URL(import.meta.url).pathname), "../../../../..");
const DAY = "2026-12-29";
const NEXT_DAY = "2026-12-30";
const TIME = "14:05";
const SLUG = "epp";
const SUBJECT = "discrete-math";
const LESSON = "D10";
const NEXT = "D11";
const KEY = `${SLUG}/${LESSON}`;
const BOARD_RELS = new Set(["wiki/_generated/courses.md", "wiki/_generated/courses.html", "wiki/shelf/index.md"]);
const SESSION_ID = "abcdef1234567890";
const INDEX = "# 索引\n\n## Courses\n\n- [[courses/epp|离散数学]]\n";
const LOG = "# 学习日志\n\n## 2026-12-28\n\n- 读了 §5.1\n";
const SUBJECT_TEXT = [
  "# 离散数学",
  "",
  "## 领域小结",
  "",
  "更新于 12-20 收课 · 离散 D1–D9",
  "",
  "- 旧的一句话。",
  "",
  "## 讲解偏好",
  "",
  "- 暂无。",
  "",
].join("\n");
const OLD_RECORDS = [
  "### 2026-12-20-01（收课：D8 · 旧的一节）",
  "",
  "- 学到哪：讲完了 · 旧的一节",
  "- 还差什么：没有",
  "- 下次从哪开始：接着讲",
  "",
  "### 2026-12-22-01（收课：D9 · 旧的一节）",
  "",
  "- 学到哪：讲完了 · 旧的一节",
  "- 还差什么：没有",
  "- 下次从哪开始：接着讲",
].join("\n");

interface Recorded {
  title: string;
  learned: string;
  left: string;
  next: string;
  nextSession: string;
  lessonLine: string;
  outline: string;
  passed: string;
  asked: string;
  storage: string;
  concept: { path: string; text: string };
  log: string;
  index: string;
  summary: string;
  afterRead: { label: string; pages: string; date: string };
  scenarios: Record<Scenario, Partial<Pick<Recorded, "left" | "passed">>>;
}

type Scenario = "book-right" | "no-book" | "wrong" | "unanswered";
type BreakName = "none" | "no-log" | "extra-tick" | "schedule" | "missing-concept";

const RECORDED = JSON.parse(
  readFileSync(new URL("./compare-recorded.json", import.meta.url), "utf8"),
) as Recorded;

interface Fixture {
  root: string;
  before: string;
  old: string;
  next: string;
  homeOld: string;
  homeNew: string;
  wsOld: string;
  wsNew: string;
  canvasId: string;
  jjEnv: NodeJS.ProcessEnv;
  record: string;
  cleanup: () => Promise<void>;
}

const fixtures: Fixture[] = [];

afterEach(async () => {
  for (const fixture of fixtures.splice(0)) await fixture.cleanup();
});

function coursePage(): string {
  const rows = [
    { id: LESSON, date: DAY, content: "第 10 课" },
    { id: NEXT, date: NEXT_DAY, content: "第 11 课" },
  ];
  return [
    "<!-- xuegen:course-state -->",
    "",
    "# 离散数学（Epp）学习计划",
    "",
    "## Key Facts",
    "",
    "- 当前周：W1 · 命题逻辑",
    "",
    "## This Week",
    "",
    "W1 · 命题逻辑",
    "",
    "- [ ] 讲 §5.1",
    "",
    "## Today",
    "",
    `日期：${DAY}`,
    "",
    "- [ ] 讲 §5.1",
    "",
    "## Next Session",
    "",
    "[[reading/epp|Epp]] §5.2。",
    "",
    "## 计划表（参考）",
    "",
    "<!-- xuegen:schedule:start rest=sun -->",
    "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
    "|---|---|---|---|---|",
    ...rows.map((row) => `| ${row.id} | ${row.date} | ${row.content} | — | — |`),
    "<!-- xuegen:schedule:end -->",
    "",
    "## Learning Record",
    "",
    OLD_RECORDS,
    "",
    "## Relationships",
    "",
    `- [[subjects/${SUBJECT}|离散数学]]`,
    "",
  ].join("\n");
}

function sectionsOf(scenario: Scenario): CanvasLessonSection[] {
  if (scenario === "no-book") return [];
  if (scenario === "wrong") {
    return [
      { material: "m1", section: "s1", label: "§5.1" },
      { material: "m1", section: "s2", label: "§5.2" },
      { material: "m1", section: "s3", label: "§5.3" },
    ];
  }
  return [{ material: "m1", section: "s1", label: "§5.1" }];
}

function materialNode(scenario: Scenario): CanvasDocNode {
  const sections = sectionsOf(scenario);
  const teach =
    scenario === "wrong"
      ? {
          s1: { status: "done", plan: [{ title: "一", from: 1, to: 1 }], cards: ["c1"] },
          s2: { status: "done", plan: [{ title: "二", from: 2, to: 2 }], cards: [] },
          s3: { status: "done", plan: [{ title: "三", from: 3, to: 3 }], cards: [] },
        }
      : undefined;
  return {
    id: "m1",
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 200,
    text: "# Book",
    xuegen: {
      kind: "material",
      format: "md",
      title: "书",
      file: "raw/books/epp.md",
      status: "ready",
      sections,
      ...(teach === undefined ? {} : { teach }),
    },
  };
}

function cardNode(scenario: Scenario): CanvasDocNode {
  const node = buildTeachCardNode({
    id: "c1",
    x: 480,
    y: 0,
    height: 120,
    card: {
      n: 1,
      title: "数列",
      covers: ["定义"],
      paragraphs: ["数列是按顺序排好的一列数。"],
      terms: ["数列"],
      ...(scenario === "wrong" || scenario === "unanswered" ? { check: "想一想数列和集合有什么不同。" } : {}),
    },
    summary: "讲数列",
    source: {
      material: scenario === "no-book" ? "@lesson" : "m1",
      section: scenario === "no-book" ? KEY : "s1",
      title: "§5.1",
    },
    at: "2026-12-29T09:00:00.000Z",
    lesson: KEY,
  });
  if (scenario !== "wrong") return node;
  const xuegen = {
    ...(node.xuegen as unknown as Record<string, unknown>),
    tries: [{ answer: "没有顺序的也能叫数列", verdict: "wrong", text: "再想想顺序。", at: "2026-12-29T09:10:00.000Z" }],
  };
  return { ...node, xuegen: xuegen as unknown as CanvasDocNode["xuegen"] };
}

async function initJj(root: string, vault: string): Promise<NodeJS.ProcessEnv> {
  const config = join(root, "jj-config.toml");
  await writeFile(config, 'user.name = "收课测试"\nuser.email = "test@example.com"\n');
  const env = { ...process.env, JJ_CONFIG: config };
  const jj = (args: string[]) =>
    execFileSync("jj", args, { cwd: vault, encoding: "utf8", env: env as NodeJS.ProcessEnv });
  jj(["git", "init"]);
  jj(["commit", "-m", "基线"]);
  return env;
}

async function makeFixture(scenario: Scenario): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "xuegen-compare-finish-"));
  const base = join(root, "base");
  const baseVault = join(base, "vault");
  const baseHome = join(base, "home");
  await mkdir(join(baseVault, "wiki", "courses", SLUG, "records"), { recursive: true });
  await mkdir(join(baseVault, "wiki", "subjects"), { recursive: true });
  await mkdir(baseHome, { recursive: true });
  const page = join(baseVault, "wiki", "courses", `${SLUG}.md`);
  await writeFile(page, coursePage());
  await chmod(page, 0o444);
  await writeFile(join(baseVault, "wiki", "index.md"), INDEX);
  await writeFile(join(baseVault, "wiki", "log.md"), LOG);
  await writeFile(join(baseVault, "wiki", "subjects", `${SUBJECT}.md`), SUBJECT_TEXT);
  await writeFile(join(baseHome, "wiki.json"), JSON.stringify({ root: baseVault }), "utf8");
  const canvas = createCanvas(
    baseVault,
    { title: "画布", subject: SUBJECT, today: DAY, now: "2026-12-29T09:00:00.000Z" },
    baseHome,
  );
  const sections = sectionsOf(scenario);
  const nodes: CanvasDocNode[] = [];
  if (scenario !== "no-book") nodes.push(materialNode(scenario));
  nodes.push(cardNode(scenario));
  patchCanvas(
    baseVault,
    canvas.id,
    {
      addNodes: nodes,
      lessons: {
        [KEY]: {
          course: SLUG,
          lesson: LESSON,
          courseTitle: "离散数学",
          topic: "数列",
          sections,
          missing: [],
          at: "2026-12-29T09:00:00.000Z",
        },
      },
    },
    "2026-12-29T09:00:00.000Z",
  );
  execFileSync(
    process.execPath,
    [join(REPO, "skills", "course", "course-state.mjs"), "dashboard", join(baseVault, "wiki", "courses"), join(baseVault, "wiki", "_generated", "courses.md")],
    { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: "pipe" },
  );
  execFileSync(
    process.execPath,
    [join(REPO, "skills", "course", "render-board.mjs"), join(baseVault, "wiki", "courses"), join(baseVault, "wiki", "_generated", "courses.html")],
    { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: "pipe" },
  );
  const before = join(root, "before");
  const old = join(root, "old");
  const next = join(root, "next");
  await cp(baseVault, before, { recursive: true });
  await cp(baseVault, old, { recursive: true });
  await cp(baseVault, next, { recursive: true });
  const jjEnv = await initJj(root, old);
  await initJj(root, next);
  await initJj(root, before);
  const homeOld = join(root, "home-old");
  const homeNew = join(root, "home-new");
  const wsOld = join(root, "ws-old");
  const wsNew = join(root, "ws-new");
  for (const dir of [homeOld, homeNew, wsOld, wsNew]) await mkdir(dir, { recursive: true });
  await writeFile(join(homeOld, "wiki.json"), JSON.stringify({ root: old }), "utf8");
  await writeFile(join(homeNew, "wiki.json"), JSON.stringify({ root: next }), "utf8");
  const fixture: Fixture = {
    root,
    before,
    old,
    next,
    homeOld,
    homeNew,
    wsOld,
    wsNew,
    canvasId: canvas.id,
    jjEnv,
    record: `${DAY}-01`,
    cleanup: async () => {
      try {
        execFileSync("chmod", ["-R", "u+rwX", root]);
      } catch {
        void 0;
      }
      await rm(root, { recursive: true, force: true });
    },
  };
  fixtures.push(fixture);
  return fixture;
}

async function cli(env: NodeJS.ProcessEnv, script: string, args: string[]): Promise<string> {
  const { stdout } = await run(process.execPath, [join(REPO, "skills", "course", script), ...args], {
    encoding: "utf8",
    env,
  });
  return stdout;
}

async function cliJson<T>(env: NodeJS.ProcessEnv, script: string, args: string[]): Promise<T> {
  return JSON.parse(await cli(env, script, args)) as T;
}

function recordBlockOf(text: string, id: string): string | null {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`### ${id}`));
  if (start === -1) return null;
  let end = start + 1;
  while (end < lines.length && !/^#{2,3} /.test(lines[end] ?? "")) end += 1;
  while (end > start + 1 && (lines[end - 1] ?? "").trim() === "") end -= 1;
  return lines.slice(start, end).join("\n");
}

function replaceRecordBlock(text: string, id: string, replacement: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`### ${id}`));
  if (start === -1) throw new Error(`没找到记录 ${id}`);
  let end = start + 1;
  while (end < lines.length && !/^#{2,3} /.test(lines[end] ?? "")) end += 1;
  while (end > start + 1 && (lines[end - 1] ?? "").trim() === "") end -= 1;
  return [...lines.slice(0, start), ...replacement.split("\n"), ...lines.slice(end)].join("\n");
}

function replaceSubjectSummary(text: string, summary: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^##\s+领域小结\s*$/.test(line.trim()));
  if (start === -1) return `${text}\n## 领域小结\n\n${summary}\n`;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i] ?? "")) {
      end = i;
      break;
    }
  }
  return [...lines.slice(0, start + 1), "", ...summary.split("\n"), "", ...lines.slice(end)].join("\n");
}

function weekRangeOf(date: string): { from: string; to: string } {
  const day = new Date(`${date}T00:00:00Z`);
  const offset = (day.getUTCDay() + 6) % 7;
  const from = new Date(day.getTime() - offset * 86_400_000);
  const to = new Date(from.getTime() + 6 * 86_400_000);
  const fmt = (value: Date): string => value.toISOString().slice(0, 10);
  return { from: fmt(from), to: fmt(to) };
}

function updateTodayAndWeek(page: string, record: string): string {
  const date = record.slice(0, 10);
  let out = page.replace(
    /^(\s*(?:-\s+)?日期\s*[：:]\s*)\d{4}-\d{2}-\d{2}/m,
    `$1${date}`,
  );
  out = out.replace(
    /日期范围\s*[：:]\s*(\d{4}-\d{2}-\d{2})\s*[~～至]\s*(\d{4}-\d{2}-\d{2})/g,
    (all, from: string, to: string) => {
      if (date >= from && date <= to) return all;
      const range = weekRangeOf(date);
      return `日期范围：${range.from} ~ ${range.to}`;
    },
  );
  return out;
}

function replaceNextSession(text: string, nextSession: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^##\s+Next Session\s*$/.test(line.trim()));
  if (start === -1) return text;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i] ?? "")) {
      end = i;
      break;
    }
  }
  return [...lines.slice(0, start + 1), "", nextSession, "", ...lines.slice(end)].join("\n");
}

function scenarioContent(scenario: Scenario): Pick<Recorded, "left" | "passed"> & Recorded {
  return { ...RECORDED, ...(RECORDED.scenarios[scenario] ?? {}) };
}

function fixedLinesOf(side: "old" | "new", scenario: Scenario, skeleton: string, breakName: BreakName): string[] {
  if (side === "new") {
    const kept = skeleton
      .split("\n")
      .filter((line) => /^完成[:：]/.test(line) || /^-\s*作答：没有，还没验证\s*$/.test(line) || /^-\s*只学了一半：/.test(line));
    if (breakName === "extra-tick") {
      return kept.map((line) => (line.startsWith("完成") ? `完成：${LESSON}、${NEXT}` : line));
    }
    return kept;
  }
  const oldDone = scenario === "book-right" || scenario === "no-book";
  return oldDone ? [`完成：${LESSON}`] : [];
}

function recordBlockFor(
  record: string,
  skeleton: string,
  side: "old" | "new",
  scenario: Scenario,
  breakName: BreakName,
): string {
  const content = scenarioContent(scenario);
  const fixed = fixedLinesOf(side, scenario, skeleton, breakName);
  const lines = [`### ${record}（收课：${LESSON} · ${content.title}）`, ""];
  if (fixed.some((line) => line.startsWith("完成"))) {
    lines.push(...fixed.filter((line) => line.startsWith("完成")), "");
  }
  lines.push(
    `- 学到哪：${content.learned}`,
    `- 还差什么：${content.left}`,
    `- 下次从哪开始：${content.next}`,
    "",
    content.lessonLine,
    content.outline,
    content.passed,
    content.asked,
    content.storage,
  );
  const rest = fixed.filter((line) => !line.startsWith("完成"));
  if (rest.length > 0) lines.push("", ...rest);
  return lines.join("\n");
}

async function fillStaged(
  staging: string,
  record: string,
  side: "old" | "new",
  scenario: Scenario,
  breakName: BreakName,
): Promise<void> {
  const content = scenarioContent(scenario);
  const pageFile = join(staging, "wiki", "courses", `${SLUG}.md`);
  let page = await readFile(pageFile, "utf8");
  const skeleton = recordBlockOf(page, record) ?? "";
  page = replaceRecordBlock(page, record, recordBlockFor(record, skeleton, side, scenario, breakName));
  page = updateTodayAndWeek(page, record);
  page = replaceNextSession(page, content.nextSession);
  if (side === "new" && breakName === "schedule") {
    page = page.replace(`| ${NEXT} | ${NEXT_DAY} | 第 11 课 |`, `| ${NEXT} | ${NEXT_DAY} | 第 11 课（改） |`);
  }
  await writeFile(pageFile, page);
  if (!(side === "new" && breakName === "missing-concept")) {
    const conceptFile = join(staging, content.concept.path);
    await mkdir(dirname(conceptFile), { recursive: true });
    await writeFile(conceptFile, content.concept.text);
  }
  if (!(side === "new" && breakName === "no-log")) {
    const logFile = join(staging, "wiki", "log.md");
    await writeFile(logFile, `${await readFile(logFile, "utf8")}${content.log}`);
  }
  const indexFile = join(staging, "wiki", "index.md");
  await writeFile(indexFile, `${await readFile(indexFile, "utf8")}${content.index}`);
  const subjectFile = join(staging, "wiki", "subjects", `${SUBJECT}.md`);
  const subjectText = await readFile(subjectFile, "utf8");
  await writeFile(subjectFile, replaceSubjectSummary(subjectText, content.summary));
}

interface ToolDefinition {
  execute(
    toolCallId: string,
    params: Record<string, unknown>,
    signal?: AbortSignal,
    onUpdate?: unknown,
    ctx?: unknown,
  ): Promise<{ content: { type: string; text?: string }[]; isError?: boolean }>;
}

async function toolFor(
  home: string,
  cwd: string,
  finish?: CourseCloseFinishOptions,
): Promise<ToolDefinition> {
  let captured: ToolDefinition | null = null;
  const factory = createCourseCloseExtension({
    repo: REPO,
    home,
    cwd,
    ...(finish === undefined ? {} : { finish }),
  });
  await factory({
    registerTool(definition: unknown) {
      captured = definition as ToolDefinition;
    },
    on() {
      return () => {};
    },
  } as unknown as Parameters<typeof factory>[0]);
  if (captured === null) throw new Error("course_close was not registered");
  return captured;
}

function oldContext(): unknown {
  const branch = [
    { type: "message", message: { role: "user", content: `开始 ${LESSON}` } },
    { type: "message", message: { role: "assistant", content: [{ type: "text", text: "数列是按顺序排好的一列数。" }] } },
  ];
  return {
    sessionManager: {
      getBranch: () => branch,
      getSessionId: () => SESSION_ID,
    },
  };
}

async function callTool(
  tool: ToolDefinition,
  params: Record<string, unknown>,
  ctx: unknown,
): Promise<string> {
  const result = await tool.execute("call", params, undefined, undefined, ctx);
  const text = result.content.map((part) => part.text ?? "").join("");
  if (result.isError === true) throw new Error(text);
  return text;
}

async function supplement(
  tool: ToolDefinition,
  ctx: unknown,
  fixture: Fixture,
  side: "old" | "new",
  scenario: Scenario,
  record: string,
  breakName: BreakName,
): Promise<void> {
  const staged = JSON.parse(await callTool(tool, { action: "stage", slug: SLUG }, ctx)) as { staging: string };
  const staging = staged.staging;
  await callTool(tool, { action: "add", staging, path: `wiki/subjects/${SUBJECT}.md` }, ctx);
  await fillStaged(staging, record, side, scenario, breakName);
  await callTool(
    tool,
    {
      action: "after-read",
      staging,
      label: RECORDED.afterRead.label,
      pages: RECORDED.afterRead.pages,
      date: DAY,
    },
    ctx,
  );
  await callTool(tool, { action: "archive", staging }, ctx);
  const checked = await callTool(tool, { action: "check", staging }, ctx);
  const check = JSON.parse(checked) as { ok: boolean };
  if (!check.ok) throw new Error(`check 没过：${checked}`);
  await callTool(tool, { action: "commit", staging }, ctx);
}

async function runOld(
  fixture: Fixture,
  scenario: Scenario,
  breakName: BreakName = "none",
): Promise<string> {
  const env = { ...fixture.jjEnv, XUEGEN_HOME: fixture.homeOld };
  const ended = await cliJson<{ heading: string }>(env, "course-close.mjs", [
    "end",
    fixture.old,
    SLUG,
    "--workspace",
    fixture.wsOld,
    "--today",
    DAY,
    "--time",
    TIME,
    "--lesson",
    LESSON,
    "--json",
  ]);
  const record = /(\d{4}-\d{2}-\d{2}-\d{2})/.exec(ended.heading)?.[1];
  if (record === undefined) throw new Error(`没拿到记录编号：${ended.heading}`);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${DAY}T${TIME}:00`));
  try {
    const tool = await toolFor(fixture.homeOld, fixture.wsOld);
    await supplement(tool, oldContext(), fixture, "old", scenario, record, breakName);
  } finally {
    vi.useRealTimers();
  }
  return record;
}

class FakeSession implements BackgroundSession {
  readonly sessionId = "bg-session";
  readonly model = { provider: "test", id: "model" };
  private readonly listeners = new Set<(event: AgentSessionEvent) => void>();
  private readonly input: BackgroundSessionInput;
  private readonly script: (input: BackgroundSessionInput) => Promise<void>;

  constructor(input: BackgroundSessionInput, script: (input: BackgroundSessionInput) => Promise<void>) {
    this.input = input;
    this.script = script;
  }

  subscribe(listener: (event: AgentSessionEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(event: unknown): void {
    for (const listener of [...this.listeners]) listener(event as AgentSessionEvent);
  }

  async prompt(_text: string): Promise<void> {
    await this.script(this.input);
    this.emit({ type: "message_end", message: { role: "assistant", stopReason: "stop" } });
  }

  async abort(): Promise<void> {}

  dispose(): void {}
}

async function runNew(
  fixture: Fixture,
  scenario: Scenario,
  breakName: BreakName = "none",
): Promise<string> {
  const env = { ...fixture.jjEnv, XUEGEN_HOME: fixture.homeNew };
  const extra = scenario === "unanswered" ? ["--unanswered"] : [];
  const finished = await cliJson<{ record: string }>(env, "course-close.mjs", [
    "finish",
    fixture.next,
    SLUG,
    "--workspace",
    fixture.wsNew,
    "--lesson",
    LESSON,
    "--today",
    DAY,
    "--time",
    TIME,
    ...extra,
    "--json",
  ]);
  const deps: CanvasFinishDeps = canvasFinishDeps({
    home: fixture.homeNew,
    vault: fixture.next,
    cwd: fixture.wsNew,
    repo: REPO,
    openSession: async (input) =>
      new FakeSession(input, async (sessionInput) => {
        const tool = await toolFor(fixture.homeNew, fixture.wsNew, sessionInput);
        await supplement(tool, oldContext(), fixture, "new", scenario, sessionInput.record, breakName);
      }),
  });
  const request: CanvasFinishRequest = {
    type: "canvas-finish",
    requestId: "r1",
    canvasId: fixture.canvasId,
    lesson: KEY,
    record: finished.record,
    action: "write",
  };
  const reply = await runCanvasFinish(request, deps);
  if (!reply.ok) throw new Error(reply.error);
  return finished.record;
}

async function compare(fixture: Fixture): Promise<{ ok: boolean; items: { id: string; old: unknown; new: unknown; same: boolean; expected: boolean }[]; code: number }> {
  try {
    const stdout = await cli(fixture.jjEnv, "compare-finish.mjs", [
      fixture.before,
      fixture.old,
      fixture.next,
      "--slug",
      SLUG,
      "--lesson",
      LESSON,
      "--json",
    ]);
    return { ...(JSON.parse(stdout) as { ok: boolean; items: { id: string; old: unknown; new: unknown; same: boolean; expected: boolean }[] }), code: 0 };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string };
    const parsed = JSON.parse(failed.stdout ?? "{}") as { ok?: boolean; items?: { id: string; old: unknown; new: unknown; same: boolean; expected: boolean }[] };
    return { ok: parsed.ok === true, items: parsed.items ?? [], code: failed.code ?? 1 };
  }
}

interface VaultEntry {
  mode: number;
  data: string;
}

async function vaultState(vault: string): Promise<Record<string, VaultEntry>> {
  const out: Record<string, VaultEntry> = {};
  const walk = async (dir: string, rel: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.name === ".jj" || entry.name === ".git") continue;
      const nextRel = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (BOARD_RELS.has(nextRel)) continue;
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) await walk(abs, nextRel);
      else if (entry.isFile()) {
        out[nextRel] = {
          mode: (await stat(abs)).mode & 0o777,
          data: (await readFile(abs)).toString("base64"),
        };
      }
    }
  };
  await walk(vault, "");
  return out;
}

async function unfinish(fixture: Fixture, record: string): Promise<void> {
  await cli(
    { ...fixture.jjEnv, XUEGEN_HOME: fixture.homeNew },
    "course-close.mjs",
    ["unfinish", fixture.next, SLUG, "--workspace", fixture.wsNew, "--record", record, "--json"],
  );
}

const SCENARIOS: { scenario: Scenario; name: string; broken: BreakName; target: string; brokenName: string }[] = [
  { scenario: "book-right", name: "有书、都答对", broken: "no-log", target: "index-log", brokenName: "新的少写日志" },
  { scenario: "no-book", name: "没有书", broken: "extra-tick", target: "other-done", brokenName: "新的多打一节的勾" },
  { scenario: "wrong", name: "一节课三个小节、答错一道", broken: "schedule", target: "schedule", brokenName: "新的改了排期" },
  { scenario: "unanswered", name: "一道题没答", broken: "missing-concept", target: "concepts", brokenName: "新的少一个知识点页" },
];

function itemOf(
  result: { items: { id: string; old: unknown; new: unknown; same: boolean; expected: boolean }[] },
  id: string,
): { id: string; old: unknown; new: unknown; same: boolean; expected: boolean } {
  const item = result.items.find((entry) => entry.id === id);
  if (item === undefined) throw new Error(`没有这一项：${id}`);
  return item;
}

describe("新的学完了和旧的下课逐项比", () => {
  for (const entry of SCENARIOS) {
    it(`${entry.name}：两边跑完比出来一样，只有清单里写明的不同`, async () => {
      const fixture = await makeFixture(entry.scenario);
      const before = await vaultState(fixture.next);
      const oldRecord = await runOld(fixture, entry.scenario);
      const newRecord = await runNew(fixture, entry.scenario);
      expect(oldRecord).toBe(fixture.record);
      expect(newRecord).toBe(fixture.record);
      const result = await compare(fixture);
      expect(result.code).toBe(0);
      expect(result.items).toHaveLength(16);
      expect(result.ok).toBe(true);
      expect(result.items.every((item) => item.expected)).toBe(true);
      expect(itemOf(result, "lecture")).toMatchObject({
        same: false,
        expected: true,
        old: { shape: "conversation" },
        new: { shape: "material" },
      });
      if (entry.scenario === "wrong") {
        expect(itemOf(result, "done")).toMatchObject({
          same: false,
          expected: true,
          old: { done: false, partial: true },
          new: { done: true, partial: false },
        });
        expect(itemOf(result, "next")).toMatchObject({ same: false, expected: true });
        expect(itemOf(result, "other-done").same).toBe(true);
        const oldPage = await readFile(join(fixture.old, "wiki", "courses", `${SLUG}.md`), "utf8");
        const newPage = await readFile(join(fixture.next, "wiki", "courses", `${SLUG}.md`), "utf8");
        expect(recordBlockOf(oldPage, oldRecord)).not.toContain(`完成：${LESSON}`);
        expect(recordBlockOf(newPage, newRecord)).toContain(`完成：${LESSON}`);
        expect(recordBlockOf(oldPage, oldRecord)).toContain("没答对");
        expect(recordBlockOf(newPage, newRecord)).toContain("没答对");
      }
      if (entry.scenario === "unanswered") {
        expect(itemOf(result, "done")).toMatchObject({
          same: false,
          expected: true,
          old: { done: false, partial: true },
          new: { done: true, partial: false },
        });
        expect(itemOf(result, "next")).toMatchObject({ same: false, expected: true });
        const oldPage = await readFile(join(fixture.old, "wiki", "courses", `${SLUG}.md`), "utf8");
        const newPage = await readFile(join(fixture.next, "wiki", "courses", `${SLUG}.md`), "utf8");
        expect(recordBlockOf(oldPage, oldRecord)).not.toContain("作答：没有，还没验证");
        expect(recordBlockOf(newPage, newRecord)).toContain("- 作答：没有，还没验证");
      }
      if (entry.scenario === "book-right" || entry.scenario === "no-book") {
        const others = result.items.filter((item) => item.id !== "lecture");
        expect(others.every((item) => item.same)).toBe(true);
      }
      await unfinish(fixture, newRecord);
      expect(await vaultState(fixture.next)).toEqual(before);
    });

    it(`${entry.name}故意弄坏：${entry.brokenName}，${entry.target} 报不同`, async () => {
      const fixture = await makeFixture(entry.scenario);
      const before = await vaultState(fixture.next);
      await runOld(fixture, entry.scenario);
      const newRecord = await runNew(fixture, entry.scenario, entry.broken);
      const result = await compare(fixture);
      expect(result.code).toBe(1);
      expect(result.ok).toBe(false);
      const item = itemOf(result, entry.target);
      expect(item.same).toBe(false);
      expect(item.expected).toBe(false);
      if (entry.target === "index-log") {
        expect(item.new).toMatchObject({ log: { appended: "" } });
      }
      if (entry.target === "other-done") {
        expect(item.old).toMatchObject({ [NEXT]: "open" });
        expect(item.new).toMatchObject({ [NEXT]: "done" });
      }
      if (entry.target === "schedule") {
        expect(String(item.old)).toContain(`| ${NEXT} |`);
        expect(String(item.new)).toContain("（改）");
      }
      if (entry.target === "concepts") {
        expect(item.old).toMatchObject({ pages: [{ action: "new", sources: true }] });
        expect(item.new).toMatchObject({ pages: [] });
      }
      await unfinish(fixture, newRecord);
      expect(await vaultState(fixture.next)).toEqual(before);
    });
  }
});
