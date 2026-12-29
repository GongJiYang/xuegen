import { execFile } from "node:child_process";
import { join } from "node:path";
import { readCanvas } from "../canvas-store.js";
import { createXuegenSession } from "../session.js";
import { roleId } from "../guard/roles.js";
import { appendRunRecord } from "../run-log-file.js";
import { runScript, type RunExecFile } from "../tools/run-script.js";
import type { BackgroundSession, CanvasFinishDeps, RecordStatus, BackgroundSessionInput } from "./deps.js";
import { cleanupFinishStaging } from "./staging.js";

export interface CanvasFinishIoOptions {
  home: string;
  vault: string;
  cwd: string;
  repo: string;
  openSession?: (input: BackgroundSessionInput) => Promise<BackgroundSession>;
  now?: () => number;
  setTimer?: (ms: number, fn: () => void) => () => void;
}

function parseStatus(stdout: string): RecordStatus {
  try {
    const parsed = JSON.parse(stdout) as { exists?: unknown; pending?: unknown };
    return { exists: parsed.exists === true, pending: parsed.pending === true };
  } catch {
    throw new Error("查不了这条学习记录");
  }
}

async function defaultOpenSession(input: BackgroundSessionInput): Promise<BackgroundSession> {
  const bundle = await createXuegenSession({ background: input });
  const session = bundle.session;
  return {
    sessionId: session.sessionId,
    get model() {
      return session.model;
    },
    prompt: (text) => session.prompt(text),
    abort: () => session.abort(),
    dispose: () => session.dispose(),
    subscribe: (listener) => session.subscribe(listener),
  };
}

export function canvasFinishDeps(options: CanvasFinishIoOptions): CanvasFinishDeps {
  const exec: RunExecFile = execFile;
  return {
    home: options.home,
    repo: options.repo,
    cwd: options.cwd,
    vault: options.vault,
    readDoc: (canvasId) => readCanvas(options.vault, canvasId),
    recordStatus: async (slug, record) => {
      const result = await runScript(exec, options.repo, join("skills", "course", "record-summary.mjs"), [
        "--vault",
        options.vault,
        "--slug",
        slug,
        "--id",
        record,
        "--status",
        "--json",
      ]);
      if (!result.ok) {
        throw new Error(result.stderr || result.stdout || result.message || "查不了这条学习记录");
      }
      return parseStatus(result.stdout);
    },
    cleanupStaging: (slug, cleanupOptions) => {
      cleanupFinishStaging(options.cwd, slug, cleanupOptions);
    },
    openSession: options.openSession ?? defaultOpenSession,
    recordRun: (input) => {
      appendRunRecord(options.home, {
        start: new Date(input.started).toISOString(),
        durationMs: Date.now() - input.started,
        session: input.sessionId ?? "",
        role: roleId({ kind: "course", slug: input.slug }),
        model: input.model ? `${input.model.provider}/${input.model.id}` : "",
        llmCalls: input.calls,
        tokens: input.tokens ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        tools: input.tools ?? {},
        toolErrors: input.toolErrors ?? 0,
        skills: input.skills ?? [],
        retries: input.retries ?? 0,
        outcome: input.ok ? "ok" : "error",
        ...(input.ok ? {} : { error: (input.error ?? "").slice(0, 200) }),
      });
    },
    now: options.now ?? Date.now,
    setTimer:
      options.setTimer ??
      ((ms, fn) => {
        const id = setTimeout(fn, ms);
        return () => clearTimeout(id);
      }),
  };
}
