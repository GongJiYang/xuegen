import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { convertToLlm, serializeConversation, type AgentSession } from "@earendil-works/pi-coding-agent";
import type { ExerciseRequest } from "../shared/exercise.js";
import {
  canvasStateFromEntries,
  lessonNotesFromEntries,
  type LessonCallRequest,
} from "../shared/lesson-calls.js";
import { canvasStateFrom, LESSON_CANVAS_CUSTOM_TYPE } from "../shared/lesson-canvas.js";
import { cardFromArgs, type LessonCardView } from "../shared/lesson-card.js";
import type { AgentToHostEvent, SessionRole } from "../shared/protocol.js";
import type { RouteReadRequest } from "../shared/route-read.js";
import type { MaterialSplitRequest } from "../shared/material-split.js";
import type { CanvasTeachRequest } from "../shared/canvas-teach.js";
import { bookText as readBookText, type BookTextResult } from "./book-text.js";
import { runExercise } from "./exercise.js";
import { modelComplete, sessionComplete } from "./exercise-complete.js";
import { readVaultRoot } from "./guard/facts.js";
import { runLessonAsk } from "./lesson-ask.js";
import { runLessonReview } from "./lesson-review.js";
import { pickReviewModel, readReviewModel } from "./lesson-review-model.js";
import { runRouteRead } from "./route-read.js";
import { routeReadDeps } from "./route-read-io.js";
import { runMaterialSplit } from "./material/split.js";
import { materialSplitDeps } from "./material/split-io.js";
import { canvasTeachDeps } from "./canvas-teach/io.js";
import { runCanvasTeach } from "./canvas-teach/run.js";
import { appendRunRecord } from "./run-log-file.js";
import { roleId } from "./guard/roles.js";
import { findModel, listAvailableModels } from "./session.js";

export interface SideCallContext {
  session: AgentSession | null;
  role: SessionRole;
  home: string;
  post(event: AgentToHostEvent): void;
}

export function findLessonCard(session: AgentSession, toolCallId: string): LessonCardView | null {
  const branch = session.sessionManager.getBranch();
  for (const entry of branch) {
    const record = entry as { type?: unknown; message?: { role?: unknown; content?: unknown } };
    if (record.type !== "message" || record.message?.role !== "assistant") continue;
    const content = record.message.content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (typeof block !== "object" || block === null) continue;
      const call = block as { type?: unknown; id?: unknown; name?: unknown; arguments?: unknown };
      if (call.type !== "toolCall" || call.id !== toolCallId || call.name !== "lesson_card") continue;
      const card = cardFromArgs(call.arguments);
      if (card === null) return null;
      const notes = lessonNotesFromEntries(branch, toolCallId);
      return notes.length > 0 ? { ...card, notes } : card;
    }
  }
  return null;
}

async function readCourseText(vault: string | null, role: SessionRole): Promise<string | null> {
  if (vault === null || role.kind !== "course") return null;
  try {
    return await readFile(join(vault, "wiki", "courses", `${role.slug}.md`), "utf8");
  } catch {
    return null;
  }
}

export async function exerciseCall(request: ExerciseRequest, ctx: SideCallContext): Promise<void> {
  const session = ctx.session;
  if (!session || (request.sessionId !== undefined && request.sessionId !== session.sessionId)) {
    ctx.post({ type: "exercise-reply", requestId: request.requestId, ok: false, error: "会话已切换" });
    return;
  }
  const reply = await runExercise(request, {
    transcript: () => serializeConversation(convertToLlm(session.messages)),
    complete: sessionComplete(session),
  });
  ctx.post(reply);
}

export async function routeReadCall(request: RouteReadRequest, ctx: SideCallContext): Promise<void> {
  const session = ctx.session;
  if (!session) {
    ctx.post({ type: "route-read-reply", requestId: request.requestId, ok: false, error: "会话尚未就绪" });
    return;
  }
  const vault = readVaultRoot(ctx.home);
  if (vault === null) {
    ctx.post({
      type: "route-read-reply",
      requestId: request.requestId,
      ok: false,
      error: "还没有设置学习库",
    });
    return;
  }
  ctx.post(await runRouteRead(request, routeReadDeps(session, vault)));
}

export async function materialSplitCall(request: MaterialSplitRequest, ctx: SideCallContext): Promise<void> {
  const fail = (error: string): void => {
    ctx.post({ type: "material-split-reply", requestId: request.requestId, ok: false, error });
  };
  const session = ctx.session;
  if (!session) {
    fail("会话尚未就绪");
    return;
  }
  const vault = readVaultRoot(ctx.home);
  if (vault === null) {
    fail("还没有设置学习库");
    return;
  }
  const started = Date.now();
  let calls = 0;
  const complete = sessionComplete(session);
  const reply = await runMaterialSplit(
    request,
    materialSplitDeps(session, vault, {
      complete: async (systemPrompt: string, user: string) => {
        calls += 1;
        return complete(systemPrompt, user);
      },
    }),
  );
  appendRunRecord(ctx.home, {
    start: new Date(started).toISOString(),
    durationMs: Date.now() - started,
    session: session.sessionId ?? "",
    role: roleId(ctx.role),
    model: session.model ? `${session.model.provider}/${session.model.id}` : "",
    llmCalls: calls,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    tools: {},
    toolErrors: 0,
    skills: [],
    retries: Math.max(0, calls - 1),
    outcome: reply.ok ? "ok" : "error",
    ...(reply.ok ? {} : { error: reply.error.slice(0, 200) }),
  });
  ctx.post(reply);
}

export async function canvasTeachCall(request: CanvasTeachRequest, ctx: SideCallContext): Promise<void> {
  const fail = (error: string): void => {
    ctx.post({ type: "canvas-teach-reply", requestId: request.requestId, ok: false, error });
  };
  const session = ctx.session;
  if (!session) {
    fail("会话尚未就绪");
    return;
  }
  const vault = readVaultRoot(ctx.home);
  if (vault === null) {
    fail("还没有设置学习库");
    return;
  }
  const started = Date.now();
  let calls = 0;
  const complete = sessionComplete(session);
  const reply = await runCanvasTeach(
    request,
    canvasTeachDeps(session, vault, ctx.home, {
      complete: async (systemPrompt: string, user: string) => {
        calls += 1;
        return complete(systemPrompt, user);
      },
    }),
  );
  appendRunRecord(ctx.home, {
    start: new Date(started).toISOString(),
    durationMs: Date.now() - started,
    session: session.sessionId ?? "",
    role: roleId(ctx.role),
    model: session.model ? `${session.model.provider}/${session.model.id}` : "",
    llmCalls: calls,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    tools: {},
    toolErrors: 0,
    skills: [],
    retries: Math.max(0, calls - 1),
    outcome: reply.ok ? "ok" : "error",
    ...(reply.ok ? {} : { error: reply.error.slice(0, 200) }),
  });
  ctx.post(reply);
}

export async function lessonCall(request: LessonCallRequest, ctx: SideCallContext): Promise<void> {
  const fail = (error: string): void => {
    ctx.post({
      type: "lesson-call-reply",
      requestId: request.requestId,
      toolCallId: request.toolCallId,
      ok: false,
      error,
    });
  };
  const session = ctx.session;
  if (!session || (request.sessionId !== undefined && request.sessionId !== session.sessionId)) {
    fail("会话已切换");
    return;
  }
  if (request.kind === "canvas-load") {
    ctx.post({
      type: "lesson-call-reply",
      requestId: request.requestId,
      toolCallId: request.toolCallId,
      ok: true,
      kind: "canvas",
      state: canvasStateFromEntries(session.sessionManager.getBranch()),
    });
    return;
  }
  if (request.kind === "canvas-save") {
    const state = canvasStateFrom(request.state);
    const previous = canvasStateFromEntries(session.sessionManager.getBranch());
    if (JSON.stringify(previous) !== JSON.stringify(state)) {
      try {
        session.sessionManager.appendCustomEntry(LESSON_CANVAS_CUSTOM_TYPE, { state });
      } catch {
        fail("没存上");
        return;
      }
    }
    ctx.post({
      type: "lesson-call-reply",
      requestId: request.requestId,
      toolCallId: request.toolCallId,
      ok: true,
      kind: "canvas",
      state,
    });
    return;
  }
  if (findLessonCard(session, request.toolCallId) === null) {
    fail("找不到这张卡");
    return;
  }
  const vault = readVaultRoot(ctx.home);
  const course = await readCourseText(vault, ctx.role);
  const bookText = (book: string, from: number, to: number): Promise<BookTextResult> =>
    vault === null
      ? Promise.resolve({ ok: false, reason: "读不到库的位置（wiki.json 缺失或没有 root）" })
      : readBookText(vault, book, from, to);
  if (request.kind === "ask") {
    const reply = await runLessonAsk(request, {
      findCard: (toolCallId) => findLessonCard(session, toolCallId),
      courseText: () => course,
      bookText,
      complete: sessionComplete(session),
      save: (note) => {
        session.sessionManager.appendCustomEntry("xuegen.lesson-ask", {
          toolCallId: request.toolCallId,
          note,
        });
      },
      now: () => new Date().toISOString(),
    });
    ctx.post(reply);
    return;
  }
  let modelInfo: { id: string; same: boolean };
  let complete: (systemPrompt: string, user: string) => Promise<string>;
  try {
    const { models } = await listAvailableModels(session);
    const picked = pickReviewModel(models, session.model, readReviewModel(ctx.home));
    if (picked === null) {
      fail("没有可用的审核模型");
      return;
    }
    const model = findModel(session, picked.provider, picked.id);
    if (model === undefined) {
      fail(`找不到审核模型 ${picked.provider}/${picked.id}`);
      return;
    }
    modelInfo = { id: picked.id, same: picked.same };
    complete = modelComplete(session, model);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
    return;
  }
  const reply = await runLessonReview(request, {
    findCard: (toolCallId) => findLessonCard(session, toolCallId),
    courseText: () => course,
    bookText,
    complete,
    model: modelInfo,
    save: (review) => {
      session.sessionManager.appendCustomEntry("xuegen.lesson-review", {
        toolCallId: request.toolCallId,
        review,
      });
    },
  });
  ctx.post(reply);
}

export { canvasAskCall } from "./canvas-ask/call.js";
export { canvasGradeCall } from "./canvas-grade/call.js";
export { canvasLinkCall } from "./canvas-link/call.js";
export { canvasReviewCall } from "./canvas-review/call.js";
export { canvasFindCall } from "./canvas-find/call.js";
