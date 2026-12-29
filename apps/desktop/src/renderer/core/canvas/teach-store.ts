import { useSyncExternalStore } from "react";
import type { CanvasTeachAction, CanvasTeachReply, CanvasTeachRequest } from "@shared/canvas-teach.js";
import * as client from "../client.js";
import { startLink } from "./link-store.js";

export const TEACH_SKELETON_WRITE_DELAY_MS = 10000;

export type TeachSkeletonPhase = "reading" | "writing";

export interface TeachReplySummary {
  action: CanvasTeachAction;
  ok: boolean;
  nodeId?: string;
  done?: boolean;
  error?: string;
}

export interface TeachRequestState {
  pendingNext: boolean;
  pendingPrepare: boolean;
  skeleton: boolean;
  phase: TeachSkeletonPhase | null;
  error: string | null;
  replySeq: number;
  lastReply: TeachReplySummary | null;
}

const EMPTY_STATE: TeachRequestState = {
  pendingNext: false, pendingPrepare: false, skeleton: false, phase: null, error: null, replySeq: 0, lastReply: null,
};

interface InternalState extends TeachRequestState {
  canvasId: string; materialId: string; sectionId: string; ahead: boolean; canLink: () => boolean;
  nextRequestId: string | null;
}

const ALWAYS_LINK = (): boolean => true;

const states = new Map<string, InternalState>();
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const activeUnsubs = new Set<() => void>();
let version = 0;
let counter = 0;

export function teachKey(canvasId: string, materialId: string, sectionId: string): string {
  return `${canvasId}\u0000${materialId}\u0000${sectionId}`;
}

export function teachKeyParts(key: string): { canvasId: string; materialId: string; sectionId: string } | null {
  const parts = key.split("\u0000");
  if (parts.length !== 3) return null;
  const [canvasId = "", materialId = "", sectionId = ""] = parts;
  return { canvasId, materialId, sectionId };
}

function emit(): void {
  version += 1;
  for (const listener of [...listeners]) listener();
}

export function subscribeTeachRequests(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function teachRequestsVersion(): number {
  return version;
}

export function useTeachRequestsVersion(): number {
  return useSyncExternalStore(subscribeTeachRequests, teachRequestsVersion, teachRequestsVersion);
}

export function getTeachRequest(key: string): TeachRequestState {
  return states.get(key) ?? EMPTY_STATE;
}

export function getAllTeachRequests(): ReadonlyArray<{ key: string; state: TeachRequestState }> {
  return [...states.entries()].map(([key, state]) => ({
    key,
    state: {
      pendingNext: state.pendingNext, pendingPrepare: state.pendingPrepare, skeleton: state.skeleton,
      phase: state.phase, error: state.error, replySeq: state.replySeq, lastReply: state.lastReply,
    },
  }));
}

function ensureState(
  canvasId: string,
  materialId: string,
  sectionId: string,
  ahead: boolean,
): InternalState {
  const key = teachKey(canvasId, materialId, sectionId);
  const existing = states.get(key);
  if (existing !== undefined) {
    if (ahead !== existing.ahead) existing.ahead = ahead;
    return existing;
  }
  const created: InternalState = {
    ...EMPTY_STATE, canvasId, materialId, sectionId, ahead, canLink: ALWAYS_LINK, nextRequestId: null,
  };
  states.set(key, created);
  return created;
}

function clearTimer(key: string): void {
  const timer = timers.get(key);
  if (timer !== undefined) clearTimeout(timer);
  timers.delete(key);
}

function updateState(key: string, patch: Partial<InternalState>): InternalState | undefined {
  const current = states.get(key);
  if (current === undefined) return undefined;
  const next: InternalState = { ...current, ...patch };
  states.set(key, next);
  return next;
}

function sendRequest(
  request: CanvasTeachRequest,
  onReply: (reply: CanvasTeachReply) => void,
): void {
  let unsubscribe = (): void => undefined;
  const cleanup = (): void => {
    unsubscribe();
    activeUnsubs.delete(cleanup);
  };
  unsubscribe = client.subscribe((event) => {
    if (event.type !== "canvas-teach-reply" || event.requestId !== request.requestId) return;
    cleanup();
    onReply(event);
  });
  activeUnsubs.add(cleanup);
  client.send(request);
}

function handlePrepareReply(key: string): void {
  const current = states.get(key);
  if (current === undefined) return;
  updateState(key, { pendingPrepare: false, replySeq: current.replySeq + 1 });
  emit();
}

function handleNextReply(
  key: string,
  requestId: string,
  reply: CanvasTeachReply,
  skeleton: boolean,
): void {
  const current = states.get(key);
  if (current === undefined || current.nextRequestId !== requestId) return;
  clearTimer(key);
  if (reply.ok) {
    const summary: TeachReplySummary = {
      action: "next", ok: true, done: reply.done,
      ...(reply.nodeId !== undefined ? { nodeId: reply.nodeId } : {}),
    };
    updateState(key, {
      pendingNext: false, skeleton: false, phase: null, error: null, nextRequestId: null,
      lastReply: summary, replySeq: current.replySeq + 1,
    });
    emit();
    if (!reply.done && current.ahead) {
      startTeachPrepare({ canvasId: current.canvasId, materialId: current.materialId, sectionId: current.sectionId });
    }
    if (reply.nodeId !== undefined && current.canLink()) {
      startLink({ canvasId: current.canvasId, nodeId: reply.nodeId });
    }
    return;
  }
  const summary: TeachReplySummary = { action: "next", ok: false, error: reply.error };
  updateState(key, {
    pendingNext: false, skeleton, phase: null, error: reply.error, nextRequestId: null,
    lastReply: summary, replySeq: current.replySeq + 1,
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
}): void {
  const key = teachKey(input.canvasId, input.materialId, input.sectionId);
  const state = ensureState(input.canvasId, input.materialId, input.sectionId, input.ahead);
  if (input.canLink !== undefined) state.canLink = input.canLink;
  if (state.pendingNext) return;
  counter += 1;
  const requestId = `ct-${Date.now()}-${counter}`;
  const next: InternalState = {
    ...state, ahead: input.ahead, pendingNext: true, skeleton: input.skeleton,
    phase: input.skeleton ? "reading" : null, error: null, nextRequestId: requestId,
  };
  states.set(key, next);
  clearTimer(key);
  if (input.skeleton) {
    const timer = setTimeout(() => {
      timers.delete(key);
      const current = states.get(key);
      if (current === undefined || current.nextRequestId !== requestId) return;
      if (!current.pendingNext || !current.skeleton) return;
      updateState(key, { phase: "writing" });
      emit();
    }, TEACH_SKELETON_WRITE_DELAY_MS);
    timers.set(key, timer);
  }
  emit();
  const request: CanvasTeachRequest = {
    type: "canvas-teach", requestId, canvasId: input.canvasId, materialId: input.materialId,
    sectionId: input.sectionId, action: "next",
    ...(input.lesson === undefined ? {} : { lesson: input.lesson }),
  };
  sendRequest(request, (reply) => handleNextReply(key, requestId, reply, input.skeleton));
}

export function startTeachPrepare(input: {
  canvasId: string;
  materialId: string;
  sectionId: string;
}): void {
  const key = teachKey(input.canvasId, input.materialId, input.sectionId);
  const state = ensureState(input.canvasId, input.materialId, input.sectionId, true);
  if (state.pendingPrepare) return;
  updateState(key, { pendingPrepare: true });
  emit();
  counter += 1;
  const request: CanvasTeachRequest = {
    type: "canvas-teach", requestId: `ct-${Date.now()}-${counter}`,
    canvasId: input.canvasId, materialId: input.materialId, sectionId: input.sectionId, action: "prepare",
  };
  sendRequest(request, () => handlePrepareReply(key));
}

export function retryTeachNext(input: {
  canvasId: string;
  materialId: string;
  sectionId: string;
  ahead: boolean;
  lesson?: string | undefined;
  canLink?: (() => boolean) | undefined;
}): void {
  const key = teachKey(input.canvasId, input.materialId, input.sectionId);
  const current = states.get(key);
  if (current !== undefined) {
    updateState(key, { error: null, skeleton: true });
  }
  startTeachNext({ ...input, skeleton: true });
}

export function stopTeachNext(input: {
  canvasId: string;
  materialId: string;
  sectionId: string;
}): void {
  const key = teachKey(input.canvasId, input.materialId, input.sectionId);
  const current = states.get(key);
  if (current === undefined || !current.pendingNext) return;
  clearTimer(key);
  updateState(key, { pendingNext: false, skeleton: false, phase: null, error: null, nextRequestId: null });
  emit();
  counter += 1;
  const request: CanvasTeachRequest = {
    type: "canvas-teach", requestId: `ct-stop-${Date.now()}-${counter}`,
    canvasId: input.canvasId, materialId: input.materialId, sectionId: input.sectionId, action: "stop",
  };
  client.send(request);
}

export function setTeachAhead(canvasId: string, ahead: boolean): void {
  for (const [key, state] of states) {
    if (state.canvasId !== canvasId || state.ahead === ahead) continue;
    states.set(key, { ...state, ahead });
  }
}

export function dismissTeachSkeleton(canvasId: string, materialId: string, sectionId: string): void {
  const key = teachKey(canvasId, materialId, sectionId);
  clearTimer(key);
  const current = states.get(key);
  if (current === undefined) return;
  updateState(key, { skeleton: false, error: null, phase: null });
  emit();
}

export function resetTeachStore(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  for (const unsubscribe of [...activeUnsubs]) unsubscribe();
  activeUnsubs.clear();
  states.clear();
  version += 1;
  for (const listener of [...listeners]) listener();
}
