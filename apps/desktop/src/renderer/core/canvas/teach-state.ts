import { useSyncExternalStore } from "react";
import type { CanvasTeachAction } from "@shared/canvas-teach.js";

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
  placeholder: boolean;
  phase: TeachSkeletonPhase | null;
  error: string | null;
  replySeq: number;
  lastReply: TeachReplySummary | null;
  pendingN: number | null;
}

const EMPTY_STATE: TeachRequestState = {
  pendingNext: false,
  pendingPrepare: false,
  skeleton: false,
  placeholder: false,
  phase: null,
  error: null,
  replySeq: 0,
  lastReply: null,
  pendingN: null,
};

export interface InternalState extends TeachRequestState {
  canvasId: string;
  materialId: string;
  sectionId: string;
  lesson: string | undefined;
  ahead: boolean;
  canLink: () => boolean;
  nextRequestId: string | null;
}

const ALWAYS_LINK = (): boolean => true;

const states = new Map<string, InternalState>();
const listeners = new Set<() => void>();
let version = 0;

export function teachKey(canvasId: string, materialId: string, sectionId: string): string {
  return `${canvasId}\u0000${materialId}\u0000${sectionId}`;
}

export function teachKeyParts(key: string): { canvasId: string; materialId: string; sectionId: string } | null {
  const parts = key.split("\u0000");
  if (parts.length !== 3) return null;
  const [canvasId = "", materialId = "", sectionId = ""] = parts;
  return { canvasId, materialId, sectionId };
}

export function emit(): void {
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

export function hasBusyTeach(canvasId: string): boolean {
  const prefix = `${canvasId}\u0000`;
  for (const [key, state] of states) {
    if (!key.startsWith(prefix)) continue;
    if (state.pendingNext || state.pendingPrepare || state.skeleton || state.placeholder) return true;
  }
  return false;
}

export function getAllTeachRequests(): ReadonlyArray<{ key: string; state: TeachRequestState }> {
  return [...states.entries()].map(([key, state]) => ({
    key,
    state: {
      pendingNext: state.pendingNext,
      pendingPrepare: state.pendingPrepare,
      skeleton: state.skeleton,
      placeholder: state.placeholder,
      phase: state.phase,
      error: state.error,
      replySeq: state.replySeq,
      lastReply: state.lastReply,
      pendingN: state.pendingN,
    },
  }));
}

export function ensureState(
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
    ...EMPTY_STATE,
    canvasId,
    materialId,
    sectionId,
    lesson: undefined,
    ahead,
    canLink: ALWAYS_LINK,
    nextRequestId: null,
  };
  states.set(key, created);
  return created;
}

export function updateState(key: string, patch: Partial<InternalState>): InternalState | undefined {
  const current = states.get(key);
  if (current === undefined) return undefined;
  const next: InternalState = { ...current, ...patch };
  states.set(key, next);
  return next;
}

export function stateOf(key: string): InternalState | undefined {
  return states.get(key);
}

export function allStates(): ReadonlyMap<string, InternalState> {
  return states;
}

export function setState(key: string, state: InternalState): void {
  states.set(key, state);
}

export function clearStates(): void {
  states.clear();
}

export function bumpTeachVersion(): void {
  version += 1;
}

export function notifyTeachListeners(): void {
  for (const listener of [...listeners]) listener();
}
