import type {
  CanvasTeachReply,
  CanvasTeachRequest,
  TeachSectionState,
} from "../../shared/canvas-teach.js";
import { canvasPluginOn } from "../../shared/plugins.js";
import {
  failReply,
  okReply,
  readLatest,
  saveReady,
  type OperationControl,
} from "./context.js";
import type { CanvasTeachDeps } from "./deps.js";
import {
  firstPromptFor,
  nextPromptFor,
  parseFirstResult,
  parseNextResult,
  thinkOf,
} from "./target-prompt.js";
import { releaseCard } from "./cards.js";
import { progressPatch, readTeachTarget, targetTone, type TeachTarget } from "./target.js";

function targetGone(reason: string): boolean {
  return reason === "这份资料已经不在画布上了" || reason === "找不到这一节";
}

async function runFirst(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  target: TeachTarget,
  control: OperationControl,
): Promise<CanvasTeachReply> {
  const settings = deps.settings();
  const think = thinkOf(settings);
  const prompt = await firstPromptFor(target, deps, settings);
  const result = await parseFirstResult(target, deps, prompt, think);
  if (!result.ok) {
    if (control.stopped()) return okReply(request, false);
    return failReply(request, `没写出来：${result.reason}`);
  }
  const baseState: TeachSectionState = { status: "teaching", plan: result.value.plan, cards: [] };
  if (control.stopped()) {
    const latest = readLatest(request, deps);
    if (typeof latest === "string") return okReply(request, false);
    saveReady({
      request,
      deps,
      target: latest,
      state: baseState,
      card: result.value.card,
      summary: result.value.summary,
    });
    return okReply(request, false);
  }
  const latest = readLatest(request, deps);
  if (typeof latest === "string") {
    return targetGone(latest) ? okReply(request, false) : failReply(request, latest);
  }
  const released = releaseCard({
    canvasId: request.canvasId,
    target: latest,
    state: baseState,
    card: result.value.card,
    summary: result.value.summary,
    lesson: request.lesson,
    deps,
  });
  return okReply(request, released.done, released.nodeId);
}

async function runNextCard(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  target: TeachTarget,
  state: TeachSectionState,
  index: number,
  control: OperationControl,
): Promise<CanvasTeachReply> {
  const planItem = state.plan[state.cards.length];
  if (planItem === undefined) return okReply(request, true);
  const settings = deps.settings();
  const think = thinkOf(settings);
  const prompt = await nextPromptFor(target, deps, state, index, settings);
  const result = await parseNextResult(target, deps, prompt, state, index, think);
  if (!result.ok) {
    if (control.stopped()) return okReply(request, false);
    return failReply(request, `没写出来：${result.reason}`);
  }
  if (control.stopped()) {
    const latest = readLatest(request, deps);
    if (typeof latest === "string" || latest.state === undefined || latest.state.status === "done") {
      return okReply(request, false);
    }
    saveReady({
      request,
      deps,
      target: latest,
      state: latest.state,
      card: result.value.card,
      summary: result.value.summary,
    });
    return okReply(request, false);
  }
  const latest = readLatest(request, deps);
  if (typeof latest === "string") {
    return targetGone(latest) ? okReply(request, false) : failReply(request, latest);
  }
  if (latest.state === undefined) return failReply(request, "找不到这一节");
  if (latest.state.status === "done") return okReply(request, true);
  const released = releaseCard({
    canvasId: request.canvasId,
    target: latest,
    state: latest.state,
    card: result.value.card,
    summary: result.value.summary,
    lesson: request.lesson,
    deps,
  });
  return okReply(request, released.done, released.nodeId);
}

async function runNext(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  target: TeachTarget,
  control: OperationControl,
): Promise<CanvasTeachReply> {
  const state = target.state;
  if (state?.status === "done") return okReply(request, true);
  if (state !== undefined && state.plan.length > 0 && state.cards.length >= state.plan.length) {
    const nextState: TeachSectionState = {
      status: "done",
      plan: state.plan,
      cards: state.cards,
      tone: state.tone ?? targetTone(target),
    };
    deps.patchDoc(request.canvasId, progressPatch(target, nextState), deps.now());
    return okReply(request, true);
  }
  if (state?.ready !== undefined) {
    const released = releaseCard({
      canvasId: request.canvasId,
      target,
      state,
      card: state.ready.card,
      summary: state.ready.summary,
      lesson: request.lesson,
      deps,
    });
    return okReply(request, released.done, released.nodeId);
  }
  if (state === undefined || state.plan.length === 0) {
    return await runFirst(request, deps, target, control);
  }
  return await runNextCard(request, deps, target, state, state.cards.length + 1, control);
}

async function runPrepare(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  target: TeachTarget,
): Promise<CanvasTeachReply> {
  if (!canvasPluginOn(target.doc.xuegen.plugins, "teach")) return okReply(request, false);
  const state = target.state;
  if (state === undefined || state.plan.length === 0 || state.cards.length === 0) {
    return okReply(request, false);
  }
  if (state.status === "done" || state.cards.length >= state.plan.length) return okReply(request, true);
  if (state.ready !== undefined) return okReply(request, false);
  const index = state.cards.length + 1;
  const planItem = state.plan[state.cards.length];
  if (planItem === undefined) return okReply(request, true);
  const settings = deps.settings();
  const think = thinkOf(settings);
  const prompt = await nextPromptFor(target, deps, state, index, settings);
  const result = await parseNextResult(target, deps, prompt, state, index, think);
  if (!result.ok) return failReply(request, `没写出来：${result.reason}`);
  const latest = readLatest(request, deps);
  if (typeof latest === "string") {
    return targetGone(latest) ? okReply(request, false) : failReply(request, latest);
  }
  const latestState = latest.state;
  if (latestState === undefined) return failReply(request, "找不到这一节");
  if (latestState.status === "done" || latestState.cards.length >= latestState.plan.length) {
    return okReply(request, true);
  }
  if (latestState.ready !== undefined) return okReply(request, false);
  saveReady({
    request,
    deps,
    target: latest,
    state: latestState,
    card: result.value.card,
    summary: result.value.summary,
  });
  return okReply(request, false);
}

export async function runOperation(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  control: OperationControl,
): Promise<CanvasTeachReply> {
  try {
    const doc = deps.readDoc(request.canvasId);
    const target = readTeachTarget(doc, request);
    if (typeof target === "string") return failReply(request, target);
    if (request.action === "prepare") return await runPrepare(request, deps, target);
    return await runNext(request, deps, target, control);
  } catch (error) {
    if (control.stopped()) return okReply(request, false);
    return failReply(request, error instanceof Error ? error.message : String(error));
  }
}
