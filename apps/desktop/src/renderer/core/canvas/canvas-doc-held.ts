import { applyCanvasPatch, type CanvasDoc, type CanvasPatch } from "@shared/canvas-doc.js";
import type { Session } from "./canvas-doc-session.js";
import { applyHeldPatches, shouldHoldPatch } from "./held-patches.js";
import { classifyPatch, enqueuePatch, type PatchKind, type QueuedPatch } from "./patch-queue.js";

export function releaseWaiters(session: Session): void {
  const waiters = session.waiters;
  session.waiters = [];
  for (const resolve of waiters) resolve();
}

export function maybeReleaseWaiters(session: Session): void {
  if (session.waiters.length === 0) return;
  if (
    session.failed ||
    (session.pending.length === 0 &&
      session.held.length === 0 &&
      session.waiting.length === 0 &&
      session.inFlight === null)
  ) {
    releaseWaiters(session);
  }
}

export function flushHeld(session: Session): void {
  if (session.held.length === 0) return;
  const held = session.held;
  session.held = [];
  for (const patch of held) {
    session.lastChangeAt = Date.now();
    session.waiting = enqueuePatch(session.waiting, patch);
  }
}

export function flushForSend(session: Session, arm: () => void): Promise<void> | null {
  if (
    session.held.length === 0 &&
    session.waiting.length === 0 &&
    session.inFlight === null &&
    session.pending.length === 0
  ) {
    return null;
  }
  return new Promise<void>((resolve) => {
    session.waiters.push(resolve);
    session.forceAll = true;
    session.forceHead = true;
    flushHeld(session);
    arm();
    maybeReleaseWaiters(session);
  });
}

export interface LocalPatchResult {
  changed: boolean;
  doc: CanvasDoc;
  error?: string;
  held?: boolean;
  queued?: boolean;
  kind?: PatchKind;
}

export function applyLocalPatch(
  session: Session,
  current: CanvasDoc,
  patch: CanvasPatch,
  now: string,
): LocalPatchResult {
  const result = applyCanvasPatch(current, patch, now);
  if (!result.ok) return { changed: false, doc: current, error: result.reason };
  if (!result.changed) return { changed: false, doc: current };
  const hold =
    session.waiters.length === 0 && shouldHoldPatch(patch, session.initialContent, result.doc);
  if (hold) {
    session.held.push(patch);
    return { changed: true, doc: result.doc, held: true };
  }
  if (result.real) flushHeld(session);
  const kind = classifyPatch(patch);
  session.lastChangeAt = Date.now();
  session.waiting = enqueuePatch(session.waiting, patch);
  if (session.failed || kind !== "text") session.forceHead = true;
  session.failed = false;
  return { changed: true, doc: result.doc, queued: true, kind };
}

export function overlayHeld(doc: CanvasDoc, session: Session): CanvasDoc {
  return applyHeldPatches(doc, session.held);
}

export function enqueueAccepted(session: Session, accepted: readonly QueuedPatch[]): void {
  for (const entry of accepted) {
    session.lastChangeAt = Date.now();
    session.waiting = enqueuePatch(session.waiting, entry.patch);
    if (session.failed || entry.kind !== "text") session.forceHead = true;
    session.failed = false;
  }
}
