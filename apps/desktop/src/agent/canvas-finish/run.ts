import type {
  CanvasFinishReply,
  CanvasFinishRequest,
  CanvasFinishState,
} from "../../shared/canvas-finish.js";
import type { RunRecord } from "../run-log.js";
import { runContextOf } from "../run-log-file.js";
import type { BackgroundSession, CanvasFinishDeps } from "./deps.js";
import { finishMaterialOf, finishPrompt } from "./prompt.js";
import { cleanReason } from "./reason.js";
import { driveBackgroundSession } from "./session-run.js";

export const FINISH_TIMEOUT_MS = 20 * 60 * 1000;

interface Waiter {
  requestId: string;
  resolve: (reply: CanvasFinishReply) => void;
}

type JobOutcome = { state: "written" } | { state: "error"; error: string };

interface Job {
  key: string;
  request: CanvasFinishRequest;
  waiters: Waiter[];
  state: "queued" | "running";
  stopRequested: boolean;
  session: BackgroundSession | null;
  outcome: JobOutcome | null;
  done: Promise<JobOutcome>;
  resolveDone: (outcome: JobOutcome) => void;
}

interface RunMeta {
  sessionId?: string | undefined;
  model?: { provider: string; id: string } | null | undefined;
  calls: number;
  tokens: RunRecord["tokens"];
  tools: Record<string, number>;
  toolErrors: number;
  skills: string[];
  retries: number;
}

const jobs = new Map<string, Job>();
const queue: Job[] = [];
let running: Job | null = null;

function keyOf(request: CanvasFinishRequest): string {
  return `${request.canvasId}\u0000${request.lesson}\u0000${request.record}`;
}

function okReply(requestId: string, state: CanvasFinishState): CanvasFinishReply {
  return { type: "canvas-finish-reply", requestId, ok: true, state };
}

function errorReply(requestId: string, error: string): CanvasFinishReply {
  return { type: "canvas-finish-reply", requestId, ok: false, error };
}

function makeJob(request: CanvasFinishRequest): Job {
  let resolveDone: (outcome: JobOutcome) => void = () => {};
  const done = new Promise<JobOutcome>((resolve) => {
    resolveDone = resolve;
  });
  const job: Job = {
    key: keyOf(request),
    request,
    waiters: [],
    state: "queued",
    stopRequested: false,
    session: null,
    outcome: null,
    done,
    resolveDone,
  };
  jobs.set(job.key, job);
  return job;
}

function settle(job: Job, outcome: JobOutcome): void {
  job.outcome = outcome;
  if (jobs.get(job.key) === job) jobs.delete(job.key);
  for (const waiter of job.waiters) {
    waiter.resolve(
      outcome.state === "written"
        ? okReply(waiter.requestId, "written")
        : errorReply(waiter.requestId, outcome.error),
    );
  }
  job.resolveDone(outcome);
}

async function runOne(
  job: Job,
  deps: CanvasFinishDeps,
  meta: RunMeta,
): Promise<JobOutcome> {
  const request = job.request;
  const slug = request.lesson.slice(0, request.lesson.indexOf("/"));
  const status = await deps.recordStatus(slug, request.record);
  if (!status.exists) return { state: "error", error: "这条学习记录不在了" };
  if (!status.pending) return { state: "written" };
  if (job.stopRequested) return { state: "error", error: "已停下" };
  const doc = deps.readDoc(request.canvasId);
  const material = finishMaterialOf(doc, request.lesson, request.record.slice(0, 10));
  if (job.stopRequested) return { state: "error", error: "已停下" };
  deps.cleanupStaging(slug, { includeCommitted: false });
  const prompt = finishPrompt(request.record, material);
  let session: BackgroundSession | null = null;
  let timedOut = false;
  let lastError: string | null = null;
  try {
    session = await deps.openSession({
      slug: material.slug,
      record: request.record,
      lectureText: material.material,
    });
    job.session = session;
    meta.sessionId = session.sessionId;
    meta.model = session.model;
    if (job.stopRequested) {
      await session.abort().catch(() => {});
    } else {
      const driven = await driveBackgroundSession(session, prompt, {
        timeoutMs: FINISH_TIMEOUT_MS,
        setTimer: deps.setTimer,
        now: deps.now,
        context: runContextOf(
          { sessionId: session.sessionId, model: session.model },
          { kind: "course", slug: material.slug },
        ),
      });
      timedOut = driven.timedOut;
      lastError = driven.lastError;
      meta.calls = driven.record.llmCalls;
      meta.tokens = driven.record.tokens;
      meta.tools = driven.record.tools;
      meta.toolErrors = driven.record.toolErrors;
      meta.skills = driven.record.skills;
      meta.retries = driven.record.retries;
    }
  } catch (error) {
    const reason = cleanReason(error instanceof Error ? error.message : String(error));
    if (reason !== "") lastError = reason;
  } finally {
    job.session = null;
    if (session !== null) {
      try {
        session.dispose();
      } catch {
        session = null;
      }
    }
  }
  let after;
  try {
    after = await deps.recordStatus(slug, request.record);
  } catch (error) {
    const reason = cleanReason(error instanceof Error ? error.message : String(error));
    return { state: "error", error: reason === "" ? "查不了这条学习记录" : reason };
  }
  if (after.exists && !after.pending) return { state: "written" };
  if (!after.exists) return { state: "error", error: "这条学习记录不在了" };
  if (timedOut) return { state: "error", error: "写了 20 分钟还没写完" };
  if (job.stopRequested) return { state: "error", error: "已停下" };
  return {
    state: "error",
    error: lastError ?? "学根停下了，但记录还没写好",
  };
}

async function runJob(job: Job, deps: CanvasFinishDeps): Promise<JobOutcome> {
  const started = deps.now();
  const slug = job.request.lesson.slice(0, job.request.lesson.indexOf("/"));
  const meta: RunMeta = {
    calls: 0,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    tools: {},
    toolErrors: 0,
    skills: [],
    retries: 0,
  };
  let outcome: JobOutcome;
  try {
    outcome = await runOne(job, deps, meta);
  } catch (error) {
    const reason = cleanReason(error instanceof Error ? error.message : String(error));
    outcome = {
      state: "error",
      error: reason === "" ? "学根停下了，但记录还没写好" : reason,
    };
  }
  try {
    deps.cleanupStaging(slug, { includeCommitted: true });
  } catch {
    void 0;
  }
  try {
    deps.recordRun({
      slug,
      started,
      sessionId: meta.sessionId,
      model: meta.model,
      calls: meta.calls,
      ok: outcome.state === "written",
      tokens: meta.tokens,
      tools: meta.tools,
      toolErrors: meta.toolErrors,
      skills: meta.skills,
      retries: meta.retries,
      ...(outcome.state === "error" ? { error: outcome.error } : {}),
    });
  } catch {
    void 0;
  }
  return outcome;
}

async function pump(deps: CanvasFinishDeps): Promise<void> {
  if (running !== null) return;
  while (queue.length > 0) {
    const job = queue.shift();
    if (job === undefined) break;
    if (job.state !== "queued") continue;
    job.state = "running";
    running = job;
    let outcome: JobOutcome;
    try {
      outcome = await runJob(job, deps);
    } catch (error) {
      outcome = {
        state: "error",
        error: cleanReason(error instanceof Error ? error.message : String(error)) || "学根停下了，但记录还没写好",
      };
    }
    settle(job, outcome);
    running = null;
  }
}

function stopReply(request: CanvasFinishRequest, job: Job | undefined): Promise<CanvasFinishReply> | CanvasFinishReply {
  if (job === undefined) return okReply(request.requestId, "idle");
  if (job.state === "queued") {
    const index = queue.indexOf(job);
    if (index !== -1) queue.splice(index, 1);
    job.stopRequested = true;
    settle(job, { state: "error", error: "已停下" });
    return okReply(request.requestId, "idle");
  }
  job.stopRequested = true;
  if (job.session !== null) void job.session.abort().catch(() => {});
  return job.done.then((outcome) =>
    okReply(request.requestId, outcome.state === "written" ? "written" : "idle"),
  );
}

export async function runCanvasFinish(
  request: CanvasFinishRequest,
  deps: CanvasFinishDeps,
): Promise<CanvasFinishReply> {
  const key = keyOf(request);
  if (request.action === "status") {
    return okReply(request.requestId, jobs.has(key) ? "writing" : "idle");
  }
  if (request.action === "stop") {
    return stopReply(request, jobs.get(key));
  }
  const existing = jobs.get(key);
  if (existing !== undefined) {
    return new Promise<CanvasFinishReply>((resolve) => {
      existing.waiters.push({ requestId: request.requestId, resolve });
    });
  }
  const job = makeJob(request);
  const pending = new Promise<CanvasFinishReply>((resolve) => {
    job.waiters.push({ requestId: request.requestId, resolve });
  });
  queue.push(job);
  void pump(deps);
  return pending;
}
