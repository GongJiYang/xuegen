import type { CanvasTeachReply, CanvasTeachRequest } from "@shared/canvas-teach.js";
import { startLink } from "./link-store.js";
import {
  allStates,
  bumpTeachVersion,
  clearStates,
  emit,
  ensureState,
  notifyTeachListeners,
  setState,
  stateOf,
  teachKey,
  updateState,
  type InternalState,
  type TeachReplySummary,
} from "./teach-state.js";
import { resetTeachRequests, sendTeachRequest, teachRequestId } from "./teach-requests.js";

export {
  getAllTeachRequests,
  getTeachRequest,
  subscribeTeachRequests,
  teachKey,
  teachKeyParts,
  teachRequestsVersion,
  useTeachRequestsVersion,
} from "./teach-state.js";
export type { TeachReplySummary, TeachRequestState, TeachSkeletonPhase } from "./teach-state.js";

export const TEACH_SKELETON_WRITE_DELAY_MS = 10000;

const timers = new Map<string, ReturnType<typeof setTimeout>>();

function clearTimer(key: string): void {
  const timer = timers.get(key);
  if (timer !== undefined) clearTimeout(timer);
  timers.delete(key);
}

function handlePrepareReply(key: string): void {
  const current = stateOf(key);
  if (current === undefined) return;
  updateState(key, {
    pendingPrepare: false,
    replySeq: current.replySeq + 1,
    lastReply: { action: "prepare", ok: true },
  });
  emit();
}

function handleNextReply(
  key: string,
  requestId: string,
  reply: CanvasTeachReply,
  skeleton: boolean,
): void {
  const current = stateOf(key);
  if (current === undefined || current.nextRequestId !== requestId) return;
  clearTimer(key);
  if (reply.ok) {
    const summary: TeachReplySummary = {
      action: "next",
      ok: true,
      done: reply.done,
      ...(reply.nodeId !== undefined ? { nodeId: reply.nodeId } : {}),
    };
    updateState(key, {
      pendingNext: false,
      skeleton: false,
      phase: null,
      error: null,
      nextRequestId: null,
      pendingN: null,
      lastReply: summary,
      replySeq: current.replySeq + 1,
    });
    emit();
    if (!reply.done && current.ahead) {
      startTeachPrepare({
        canvasId: current.canvasId,
        materialId: current.materialId,
        sectionId: current.sectionId,
        ...(current.lesson === undefined ? {} : { lesson: current.lesson }),
      });
    }
    if (reply.nodeId !== undefined && current.canLink()) {
      startLink({ canvasId: current.canvasId, nodeId: reply.nodeId });
    }
    return;
  }
  const summary: TeachReplySummary = { action: "next", ok: false, error: reply.error };
  updateState(key, {
    pendingNext: false,
    skeleton,
    phase: null,
    error: reply.error,
    nextRequestId: null,
    pendingN: null,
    lastReply: summary,
    replySeq: current.replySeq + 1,
  });
  emit();
}

export function startTeachNext(input: {
  canvasId: string;
  materialId: string;
  sectionId: string;
  skeleton: boolean;
  ahead: boolean;
  lesson?: string | undefined;
  canLink?: (() => boolean) | undefined;
  n?: number | undefined;
}): void {
  const key = teachKey(input.canvasId, input.materialId, input.sectionId);
  const state = ensureState(input.canvasId, input.materialId, input.sectionId, input.ahead);
  if (input.canLink !== undefined) state.canLink = input.canLink;
  if (state.pendingNext) return;
  const lesson = input.lesson ?? state.lesson;
  const requestId = teachRequestId("ct");
  const next: InternalState = {
    ...state,
    lesson,
    ahead: input.ahead,
    pendingNext: true,
    skeleton: input.skeleton,
    placeholder: false,
    phase: input.skeleton ? "reading" : null,
    error: null,
    nextRequestId: requestId,
    pendingN: input.n ?? null,
  };
  updateState(key, next);
  clearTimer(key);
  if (input.skeleton) {
    const timer = setTimeout(() => {
      timers.delete(key);
      const current = stateOf(key);
      if (current === undefined || current.nextRequestId !== requestId) return;
      if (!current.pendingNext || !current.skeleton) return;
      updateState(key, { phase: "writing" });
      emit();
    }, TEACH_SKELETON_WRITE_DELAY_MS);
    timers.set(key, timer);
  }
  emit();
  const request: CanvasTeachRequest = {
    type: "canvas-teach",
    requestId,
    canvasId: input.canvasId,
    materialId: input.materialId,
    sectionId: input.sectionId,
    action: "next",
    ...(lesson === undefined ? {} : { lesson }),
  };
  sendTeachRequest(request, (reply) => handleNextReply(key, requestId, reply, input.skeleton));
}

export function setTeachPlaceholder(input: {
  canvasId: string;
  materialId: string;
  sectionId: string;
  ahead: boolean;
  canLink?: (() => boolean) | undefined;
}): void {
  const key = teachKey(input.canvasId, input.materialId, input.sectionId);
  const state = ensureState(input.canvasId, input.materialId, input.sectionId, input.ahead);
  if (input.canLink !== undefined) state.canLink = input.canLink;
  if (state.pendingNext || state.placeholder) return;
  updateState(key, {
    lesson: undefined,
    ahead: input.ahead,
    pendingNext: false,
    skeleton: true,
    placeholder: true,
    phase: "reading",
    error: null,
    pendingN: null,
  });
  emit();
}

export function clearTeachPlaceholder(canvasId: string, materialId: string, sectionId: string): void {
  const key = teachKey(canvasId, materialId, sectionId);
  const current = stateOf(key);
  if (current === undefined || !current.placeholder) return;
  updateState(key, { skeleton: false, placeholder: false, phase: null, error: null });
  emit();
}

export function startTeachPrepare(input: {
  canvasId: string;
  materialId: string;
  sectionId: string;
  lesson?: string | undefined;
}): void {
  const key = teachKey(input.canvasId, input.materialId, input.sectionId);
  const state = ensureState(input.canvasId, input.materialId, input.sectionId, true);
  if (state.pendingPrepare) return;
  const lesson = input.lesson ?? state.lesson;
  updateState(key, { pendingPrepare: true, lesson });
  emit();
  const request: CanvasTeachRequest = {
    type: "canvas-teach",
    requestId: teachRequestId("ct"),
    canvasId: input.canvasId,
    materialId: input.materialId,
    sectionId: input.sectionId,
    action: "prepare",
    ...(lesson === undefined ? {} : { lesson }),
  };
  sendTeachRequest(request, () => handlePrepareReply(key));
}

export function retryTeachNext(input: {
  canvasId: string;
  materialId: string;
  sectionId: string;
  ahead: boolean;
  lesson?: string | undefined;
  canLink?: (() => boolean) | undefined;
  n?: number | undefined;
}): void {
  const key = teachKey(input.canvasId, input.materialId, input.sectionId);
  const current = stateOf(key);
  if (current !== undefined) {
    updateState(key, { error: null, skeleton: true });
  }
  startTeachNext({ ...input, skeleton: true });
}

export function stopTeachNext(input: {
  canvasId: string;
  materialId: string;
  sectionId: string;
  lesson?: string | undefined;
}): void {
  const key = teachKey(input.canvasId, input.materialId, input.sectionId);
  const current = stateOf(key);
  if (current === undefined || !current.pendingNext) return;
  clearTimer(key);
  const lesson = input.lesson ?? current.lesson;
  updateState(key, {
    pendingNext: false,
    skeleton: false,
    phase: null,
    error: null,
    nextRequestId: null,
    pendingN: null,
    lesson,
  });
  emit();
  const request: CanvasTeachRequest = {
    type: "canvas-teach",
    requestId: teachRequestId("ct-stop"),
    canvasId: input.canvasId,
    materialId: input.materialId,
    sectionId: input.sectionId,
    action: "stop",
    ...(lesson === undefined ? {} : { lesson }),
  };
  sendTeachRequest(request);
}

export function setTeachAhead(canvasId: string, ahead: boolean): void {
  for (const [key, state] of allStates()) {
    if (state.canvasId !== canvasId || state.ahead === ahead) continue;
    setState(key, { ...state, ahead });
  }
}

export function dismissTeachSkeleton(canvasId: string, materialId: string, sectionId: string): void {
  const key = teachKey(canvasId, materialId, sectionId);
  clearTimer(key);
  const current = stateOf(key);
  if (current === undefined) return;
  updateState(key, { skeleton: false, error: null, phase: null, pendingN: null });
  emit();
}

export function resetTeachStore(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  resetTeachRequests();
  clearStates();
  bumpTeachVersion();
  notifyTeachListeners();
}
