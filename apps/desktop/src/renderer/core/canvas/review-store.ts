import { useSyncExternalStore } from "react";
import type {
  CanvasReviewAction,
  CanvasReviewBefore,
  CanvasReviewReply,
  CanvasReviewRequest,
} from "@shared/canvas-review.js";
import type { LessonReview } from "@shared/lesson-calls.js";
import * as client from "../client.js";

export interface ReviewReplySummary {
  action: CanvasReviewAction;
  ok: boolean;
  error?: string;
  review?: LessonReview | null;
  before?: CanvasReviewBefore;
}

export interface ReviewCardState {
  pending: CanvasReviewAction | null;
  failed: string | null;
  replySeq: number;
  lastReply: ReviewReplySummary | null;
}

export interface ReviewCardEntry {
  key: string;
  canvasId: string;
  nodeId: string;
  state: ReviewCardState;
}

const EMPTY_STATE: ReviewCardState = {
  pending: null,
  failed: null,
  replySeq: 0,
  lastReply: null,
};

const states = new Map<string, ReviewCardState>();
const listeners = new Set<() => void>();
const activeByKey = new Map<string, () => void>();
const autoClaimed = new Set<string>();
let version = 0;
let counter = 0;

function keyOf(canvasId: string, nodeId: string): string {
  return `${canvasId}\u0000${nodeId}`;
}

function emit(): void {
  version += 1;
  for (const listener of [...listeners]) listener();
}

function summaryOf(
  reply: CanvasReviewReply,
  action: CanvasReviewAction,
  fallbackBefore?: CanvasReviewBefore,
): ReviewReplySummary {
  if (!reply.ok) return { action, ok: false, error: reply.error };
  const before = reply.before ?? (action === "fix" ? fallbackBefore : undefined);
  return {
    action,
    ok: true,
    review: reply.review ?? null,
    ...(before === undefined ? {} : { before }),
  };
}

export function subscribeReview(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function reviewVersion(): number {
  return version;
}

export function useReviewVersion(): number {
  return useSyncExternalStore(subscribeReview, reviewVersion, reviewVersion);
}

export function claimAutoReview(canvasId: string, nodeId: string): boolean {
  const key = keyOf(canvasId, nodeId);
  if (autoClaimed.has(key)) return false;
  autoClaimed.add(key);
  return true;
}

export function getReviewState(canvasId: string, nodeId: string): ReviewCardState {
  return states.get(keyOf(canvasId, nodeId)) ?? EMPTY_STATE;
}

export function getAllReviewStates(): readonly ReviewCardEntry[] {
  return [...states.entries()].map(([key, state]) => {
    const [canvasId = "", nodeId = ""] = key.split("\u0000");
    return { key, canvasId, nodeId, state };
  });
}

function sendRequest(
  key: string,
  request: CanvasReviewRequest,
  onReply: (reply: CanvasReviewReply) => void,
): void {
  let unsubscribe = (): void => undefined;
  const cleanup = (): void => {
    unsubscribe();
    activeByKey.delete(key);
  };
  unsubscribe = client.subscribe((event) => {
    if (event.type !== "canvas-review-reply" || event.requestId !== request.requestId) return;
    cleanup();
    onReply(event);
  });
  activeByKey.set(key, cleanup);
  client.send(request);
}

export function startReview(input: {
  canvasId: string;
  nodeId: string;
  action: CanvasReviewAction;
  before?: CanvasReviewBefore | undefined;
}): boolean {
  const key = keyOf(input.canvasId, input.nodeId);
  const current = states.get(key) ?? EMPTY_STATE;
  if (current.pending !== null) return false;
  counter += 1;
  const requestId = `crv-${Date.now()}-${counter}`;
  states.set(key, { ...current, pending: input.action, failed: null });
  emit();
  const request: CanvasReviewRequest = {
    type: "canvas-review",
    requestId,
    canvasId: input.canvasId,
    nodeId: input.nodeId,
    action: input.action,
  };
  sendRequest(key, request, (reply) => {
    const latest = states.get(key);
    if (latest === undefined) return;
    states.set(key, {
      ...latest,
      pending: null,
      failed: reply.ok ? null : reply.error,
      replySeq: latest.replySeq + 1,
      lastReply: summaryOf(reply, input.action, input.before),
    });
    emit();
  });
  return true;
}

export function dropCanvasReviews(canvasId: string): void {
  let changed = false;
  for (const key of [...states.keys()]) {
    if (!key.startsWith(`${canvasId}\u0000`)) continue;
    const cleanup = activeByKey.get(key);
    if (cleanup !== undefined) cleanup();
    states.delete(key);
    changed = true;
  }
  if (changed) emit();
}

export function resetReviewStore(): void {
  for (const cleanup of [...activeByKey.values()]) cleanup();
  activeByKey.clear();
  autoClaimed.clear();
  states.clear();
  version += 1;
  for (const listener of [...listeners]) listener();
}
