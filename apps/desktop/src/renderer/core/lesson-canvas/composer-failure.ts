import { useEffect, useSyncExternalStore } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import type { CanvasFailureInfo, FailureSubject } from "../lesson-article/failure-notice.js";

let snapshot: CanvasFailureInfo | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): CanvasFailureInfo | null {
  return snapshot;
}

function notify(): void {
  for (const listener of listeners) listener();
}

function sameSubject(left: FailureSubject, right: FailureSubject): boolean {
  if (left.kind !== right.kind) return false;
  return left.kind !== "question" || (right.kind === "question" && left.text === right.text);
}

function sameRetry(left: ChatMessage["retry"], right: ChatMessage["retry"]): boolean {
  if (left === right) return true;
  if (left === undefined || right === undefined) return false;
  if (typeof left === "string" || typeof right === "string") return left === right;
  return left.attempt === right.attempt && left.maxAttempts === right.maxAttempts;
}

function sameFailure(left: CanvasFailureInfo, right: CanvasFailureInfo): boolean {
  return (
    left.failure.id === right.failure.id &&
    left.failure.markdown === right.failure.markdown &&
    left.failure.errorMessage === right.failure.errorMessage &&
    left.failure.provider === right.failure.provider &&
    left.failure.streaming === right.failure.streaming &&
    sameRetry(left.failure.retry, right.failure.retry) &&
    left.partial === right.partial &&
    sameSubject(left.subject, right.subject)
  );
}

export function publishComposerFailure(failure: CanvasFailureInfo): CanvasFailureInfo {
  if (snapshot !== null && sameFailure(snapshot, failure)) return snapshot;
  snapshot = failure;
  notify();
  return failure;
}

export function clearComposerFailure(published: CanvasFailureInfo): void {
  if (snapshot !== published) return;
  snapshot = null;
  notify();
}

export function useComposerFailure(): CanvasFailureInfo | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function usePublishComposerFailure(failure: CanvasFailureInfo | null): void {
  useEffect(() => {
    if (failure === null) return;
    const published = publishComposerFailure(failure);
    return () => {
      clearComposerFailure(published);
    };
  }, [failure]);
}
