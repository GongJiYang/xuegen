import { useSyncExternalStore } from "react";
import type { CanvasGradeReply, CanvasGradeRequest, GradeVerdict } from "@shared/canvas-ask.js";
import * as client from "../client.js";

export interface GradeResult {
  answer: string;
  verdict: GradeVerdict;
  text: string;
}

export interface GradeState {
  pending: boolean;
  error: string | null;
  result: GradeResult | null;
  replySeq: number;
  lastReply:
    | { ok: true; verdict: GradeVerdict; text: string }
    | { ok: false; error: string }
    | null;
}

export interface GradeEntry extends GradeState {
  key: string;
  canvasId: string;
  nodeId: string;
}

type InternalGradeState = GradeEntry;

const EMPTY_STATE: GradeState = {
  pending: false,
  error: null,
  result: null,
  replySeq: 0,
  lastReply: null,
};

const states = new Map<string, InternalGradeState>();
const listeners = new Set<() => void>();
const activeUnsubs = new Set<() => void>();
let version = 0;
let counter = 0;

function emit(): void {
  version += 1;
  for (const listener of [...listeners]) listener();
}

export function gradeKey(canvasId: string, nodeId: string): string {
  return `${canvasId}\u0000${nodeId}`;
}

export function subscribeGrade(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function gradeVersion(): number {
  return version;
}

export function useGradeVersion(): number {
  return useSyncExternalStore(subscribeGrade, gradeVersion, gradeVersion);
}

export function getGradeState(canvasId: string, nodeId: string): GradeState {
  return states.get(gradeKey(canvasId, nodeId)) ?? EMPTY_STATE;
}

export function useGradeState(canvasId: string, nodeId: string): GradeState {
  return useSyncExternalStore(
    subscribeGrade,
    () => getGradeState(canvasId, nodeId),
    () => getGradeState(canvasId, nodeId),
  );
}

export function getGradeEntries(): readonly GradeEntry[] {
  return [...states.values()];
}

function ensureState(canvasId: string, nodeId: string): InternalGradeState {
  const key = gradeKey(canvasId, nodeId);
  const existing = states.get(key);
  if (existing !== undefined) return existing;
  const created: InternalGradeState = { ...EMPTY_STATE, key, canvasId, nodeId };
  states.set(key, created);
  return created;
}

function sendRequest(
  request: CanvasGradeRequest,
  onReply: (reply: CanvasGradeReply) => void,
): void {
  let unsubscribe = (): void => undefined;
  const cleanup = (): void => {
    unsubscribe();
    activeUnsubs.delete(cleanup);
  };
  unsubscribe = client.subscribe((event) => {
    if (event.type !== "canvas-grade-reply" || event.requestId !== request.requestId) return;
    cleanup();
    onReply(event);
  });
  activeUnsubs.add(cleanup);
  client.send(request);
}

function handleReply(key: string, answer: string, reply: CanvasGradeReply): void {
  const current = states.get(key);
  if (current === undefined) return;
  if (reply.ok) {
    states.set(key, {
      ...current,
      pending: false,
      error: null,
      result: { answer, verdict: reply.verdict, text: reply.text },
      lastReply: { ok: true, verdict: reply.verdict, text: reply.text },
      replySeq: current.replySeq + 1,
    });
    emit();
    return;
  }
  states.set(key, {
    ...current,
    pending: false,
    error: reply.error,
    lastReply: { ok: false, error: reply.error },
    replySeq: current.replySeq + 1,
  });
  emit();
}

export function sendGrade(input: { canvasId: string; nodeId: string; answer: string }): void {
  const answer = input.answer.trim();
  if (answer === "") return;
  const state = ensureState(input.canvasId, input.nodeId);
  if (state.pending) return;
  const key = state.key;
  states.set(key, { ...state, pending: true, error: null });
  emit();
  counter += 1;
  const requestId = `cg-${Date.now()}-${counter}`;
  const request: CanvasGradeRequest = {
    type: "canvas-grade",
    requestId,
    canvasId: input.canvasId,
    nodeId: input.nodeId,
    answer,
  };
  sendRequest(request, (reply) => handleReply(key, answer, reply));
}

export function resetGradeStore(): void {
  for (const unsubscribe of [...activeUnsubs]) unsubscribe();
  activeUnsubs.clear();
  states.clear();
  version += 1;
  for (const listener of [...listeners]) listener();
}
