/**
 * Eval harness: build a throwaway synthetic vault, open a real Pi session
 * against it, send one turn and collect what happened.
 *
 * Everything lives under `os.tmpdir()`; the real `~/.xuegen` is only read (to
 * copy `models.json` / `settings.json`) and never written. One env is used for
 * every scenario in a run because Pi captures its paths from the environment
 * when its modules first load.
 */

import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { makeFixture } from "../e2e/make-fixture.mjs";
import { repoRoot } from "../src/agent/environment.js";
import { localDate, runContextOf } from "../src/agent/run-log-file.js";
import {
  createRunState,
  foldRunEvent,
  type RunContext,
  type RunRecord,
} from "../src/agent/run-log.js";
import { createXuegenSession } from "../src/agent/session.js";
import type { AgentSession, AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { SessionRole } from "../src/shared/protocol.js";
import { scheduleWithToday } from "./schedule-today.js";

export interface EvalEnv {
  root: string;
  home: string;
  vault: string;
  workspace: string;
  today: string;
}

export interface TurnResult {
  record: RunRecord | null;
  answer: string;
  turnText: string;
  timedOut: boolean;
}

/** The user's real home; read-only source for the model config. */
function realHome(): string {
  return process.env.XUEGEN_HOME || join(homedir(), ".xuegen");
}

/**
 * Create `xuegen-eval-<scenario>-XXXX/` under the temp dir, copy the synthetic
 * vault into it, bring in the real model config, and make the vault a jj repo.
 */
export async function prepareEnv(scenario: string, model?: string): Promise<EvalEnv> {
  const root = mkdtempSync(join(tmpdir(), `xuegen-eval-${scenario}-`));
  const made = await makeFixture(root);
  const workspace = join(root, "workspace");
  copyModelConfig(made.home, model);
  jjInit(made.vault);
  return { root, home: made.home, vault: made.vault, workspace, today: localDate(new Date()) };
}

/** Copy only `models.json` and `settings.json` from the real home. */
function copyModelConfig(home: string, model: string | undefined): void {
  const source = realHome();
  for (const name of ["models.json", "settings.json"]) {
    const from = join(source, name);
    if (!existsSync(from)) {
      throw new Error(`缺少 ${from}：评测需要真实的模型配置（只复制这一个文件，不改它）。`);
    }
    copyFileSync(from, join(home, name));
  }
  if (model === undefined) return;
  const [provider, id] = model.split("/");
  if (!provider || !id) throw new Error(`--model 要写成 provider/id，收到：${model}`);
  const settingsPath = join(home, "settings.json");
  const settings = JSON.parse(readFileSync(settingsPath, "utf8")) as Record<string, unknown>;
  settings.defaultProvider = provider;
  settings.defaultModel = id;
  writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
}

function jjInit(vault: string): void {
  try {
    jj(vault, ["git", "init"]);
    jj(vault, ["commit", "-m", "评测起点"]);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new Error("找不到 jj：收课场景需要 jj（安装 jj 后重跑）。");
    }
    throw error;
  }
}

function jj(cwd: string, args: string[]): string {
  return execFileSync("jj", ["--config", "user.name=eval", "--config", "user.email=eval@example.com", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

/** Set the env vars `applyXuegenEnvironment` reads; return a restore function. */
export function activateEnv(env: EvalEnv): () => void {
  const before = {
    home: process.env.XUEGEN_HOME,
    cwd: process.env.XUEGEN_DESKTOP_CWD,
  };
  process.env.XUEGEN_HOME = env.home;
  process.env.XUEGEN_DESKTOP_CWD = env.workspace;
  return () => {
    restore("XUEGEN_HOME", before.home);
    restore("XUEGEN_DESKTOP_CWD", before.cwd);
  };
}

function restore(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

/** Open a fresh Pi session for `role` against the prepared env. */
export async function openSession(role: SessionRole): Promise<AgentSession> {
  const bundle = await createXuegenSession({ continueRecent: false, role });
  return bundle.session;
}

/** Send one prompt and wait for `agent_settled` (or abort after the timeout). */
export async function sendAndWait(
  session: AgentSession,
  text: string,
  context: RunContext,
  timeoutMs = 6 * 60 * 1000,
): Promise<TurnResult> {
  let state = createRunState();
  let record: RunRecord | null = null;
  let timedOut = false;
  let resolveSettled: (() => void) | null = null;
  const settled = new Promise<void>((resolve) => {
    resolveSettled = resolve;
  });
  const unsubscribe = session.subscribe((event: AgentSessionEvent) => {
    const folded = foldRunEvent(state, event, Date.now(), context);
    state = folded.state;
    if (folded.record !== null) {
      record = folded.record;
      resolveSettled?.();
    }
  });
  const timer = setTimeout(() => {
    timedOut = true;
    void session.abort();
    resolveSettled?.();
  }, timeoutMs);
  const start = session.messages.length;
  try {
    await session.prompt(text);
    await settled;
  } finally {
    clearTimeout(timer);
    unsubscribe();
  }
  return { record, answer: lastAssistantText(session), turnText: turnTextSince(session, start), timedOut };
}

/** The run context for a session and role, matching `<home>/runs/*.jsonl`. */
export function contextOf(session: AgentSession, role: SessionRole): RunContext {
  return runContextOf(session, role);
}

function sessionMessages(session: AgentSession): Array<{ role?: string; content?: unknown }> {
  return session.messages as Array<{ role?: string; content?: unknown }>;
}

function lastAssistantText(session: AgentSession): string {
  const messages = sessionMessages(session);
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== "assistant") continue;
    return textOf(message.content);
  }
  return "";
}

function turnTextSince(session: AgentSession, start: number): string {
  const texts: string[] = [];
  for (const message of sessionMessages(session).slice(start)) {
    if (message.role !== "assistant") continue;
    texts.push(textOf(message.content));
  }
  return texts.join("\n");
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const part of content) {
    if (
      typeof part === "object" &&
      part !== null &&
      (part as { type?: unknown }).type === "text" &&
      typeof (part as { text?: unknown }).text === "string"
    ) {
      parts.push((part as { text: string }).text);
    }
  }
  return parts.join("");
}

/** Run `course-schedule.mjs shift` on the temp vault, then re-lock and commit. */
export function shiftCourseToToday(env: EvalEnv, slug: string): void {
  const courseFile = join(env.vault, "wiki", "courses", `${slug}.md`);
  unlockCourses(env.vault);
  try {
    const before = readFileSync(courseFile, "utf8");
    const after = scheduleWithToday(before, env.today);
    if (after !== before) writeFileSync(courseFile, after);
    execFileSync(
      process.execPath,
      [join(repoRoot, "skills", "course", "course-schedule.mjs"), "shift", courseFile, "--today", env.today, "--write"],
      { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } finally {
    lockCourses(env.vault);
  }
  jj(env.vault, ["commit", "-m", "评测：排到今天"]);
}

function unlockCourses(vault: string): void {
  const dir = join(vault, "wiki", "courses");
  for (const name of readdirSync(dir)) {
    if (name.endsWith(".md")) chmodSync(join(dir, name), 0o644);
  }
  chmodSync(dir, 0o755);
}

/** Remove the temp dir, making the read-only course tree writable first. */
export function cleanupEnv(env: EvalEnv): void {
  makeWritable(env.vault);
  rmSync(env.root, { recursive: true, force: true });
}

/** chmod 0755 every directory (and 0644 every file) so `rm` can descend. */
function makeWritable(dir: string): void {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) makeWritable(join(dir, entry.name));
  }
  try {
    chmodSync(dir, 0o755);
  } catch {
    // Already writable or gone.
  }
}

function lockCourses(vault: string): void {
  const dir = join(vault, "wiki", "courses");
  for (const name of readdirSync(dir)) {
    if (name.endsWith(".md")) chmodSync(join(dir, name), 0o444);
  }
  chmodSync(dir, 0o555);
}

/** Description lines of jj commits whose description starts with `prefix`. */
export function jjLog(vault: string, prefix: string): string {
  try {
    return jj(vault, ["log", "-r", `description(glob:"${prefix}*")`, "--no-graph", "-T", "description"]);
  } catch {
    return "";
  }
}

/** Description lines of jj commits whose description starts with 收课. */
export function jjCloseLog(vault: string): string {
  return jjLog(vault, "收课");
}

/** `bookshelf.mjs draft check` exit code and stderr. */
export function draftCheck(vault: string, slug: string): { code: number; stderr: string } {
  try {
    execFileSync(
      process.execPath,
      [join(repoRoot, "skills", "reading", "bookshelf.mjs"), "draft", "check", vault, slug],
      { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    return { code: 0, stderr: "" };
  } catch (error) {
    const status = (error as { status?: number }).status ?? 1;
    const stderr = (error as { stderr?: string }).stderr ?? String(error);
    return { code: status, stderr: String(stderr) };
  }
}

/** Run `course-close.mjs abort` on one staging directory. */
export type AbortRunner = (stagingDir: string) => void;

/**
 * Remove `<workspace>/.close/*` directories that were never committed, so a
 * timed-out close turn does not make the next scenario stop on leftover staging.
 * Returns how many were aborted.
 */
export function abortLeftoverStaging(env: EvalEnv, runAbort: AbortRunner = defaultAbort): number {
  const closeDir = join(env.workspace, ".close");
  if (!existsSync(closeDir)) return 0;
  let aborted = 0;
  for (const entry of readdirSync(closeDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const stagingDir = join(closeDir, entry.name);
    if (existsSync(join(stagingDir, "committed"))) continue;
    runAbort(stagingDir);
    aborted += 1;
  }
  return aborted;
}

function defaultAbort(stagingDir: string): void {
  execFileSync(
    process.execPath,
    [join(repoRoot, "skills", "course", "course-close.mjs"), "abort", stagingDir],
    { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
}

/** Short commit id for the results archive. */
export function gitHead(): string {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

/** The model the temp settings resolve to, as `provider/id`. */
export function configuredModel(home: string): string {
  try {
    const settings = JSON.parse(readFileSync(join(home, "settings.json"), "utf8")) as {
      defaultProvider?: string;
      defaultModel?: string;
    };
    if (settings.defaultProvider && settings.defaultModel) {
      return `${settings.defaultProvider}/${settings.defaultModel}`;
    }
  } catch {
    // Fall through to the empty label.
  }
  return "";
}
