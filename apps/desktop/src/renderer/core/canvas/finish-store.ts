import { useSyncExternalStore } from "react";
import type { CanvasDoc, CanvasLessonEntry } from "@shared/canvas-doc.js";
import { lessonContentOf } from "@shared/canvas-lesson-content.js";

export type FinishPhase = "none" | "starting" | "writing" | "written" | "failed" | "undoing";

export interface FinishState {
  phase: FinishPhase;
  error: string | null;
  retryable?: boolean;
}

export interface FinishDeps {
  readDoc(canvasId: string): Promise<CanvasDoc>;
  patchLesson(
    canvasId: string,
    key: string,
    change: (entry: CanvasLessonEntry) => CanvasLessonEntry,
  ): Promise<void>;
  finish(input: {
    slug: string;
    lesson: string;
    unanswered: boolean;
  }): Promise<{ ok: true; record: string; undoable: boolean } | { ok: false; error: string }>;
  unfinish(input: { slug: string; record: string }): Promise<{ ok: true } | { ok: false; error: string }>;
  recordStatus(input: {
    slug: string;
    record: string;
  }): Promise<{ ok: true; exists: boolean; pending: boolean } | { ok: false; error: string }>;
  background(input: {
    canvasId: string;
    key: string;
    record: string;
    action: "write" | "stop" | "status";
  }): Promise<{ ok: true; state: "written" | "writing" | "idle" } | { ok: false; error: string }>;
  notify(message: string): void;
  now(): string;
}

type BackgroundReply = Awaited<ReturnType<FinishDeps["background"]>>;
type UnfinishReply = Awaited<ReturnType<FinishDeps["unfinish"]>>;
type RecordStatusReply = Awaited<ReturnType<FinishDeps["recordStatus"]>>;

const EMPTY_STATE: FinishState = { phase: "none", error: null };

const states = new Map<string, FinishState>();
const listeners = new Set<() => void>();
const checking = new Map<string, Promise<void>>();

function stateKey(canvasId: string, key: string): string {
  return `${canvasId}\u0000${key}`;
}

function emit(): void {
  for (const listener of [...listeners]) listener();
}

function subscribeFinish(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getFinishState(canvasId: string, key: string): FinishState {
  return states.get(stateKey(canvasId, key)) ?? EMPTY_STATE;
}

export function useFinishState(canvasId: string, key: string): FinishState {
  return useSyncExternalStore(
    subscribeFinish,
    () => getFinishState(canvasId, key),
    () => getFinishState(canvasId, key),
  );
}

function setPhase(
  sk: string,
  phase: FinishPhase,
  error: string | null,
  retryable?: boolean,
): void {
  states.set(sk, retryable === undefined ? { phase, error } : { phase, error, retryable });
  emit();
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function partsOf(key: string): { slug: string; lesson: string } {
  const at = key.indexOf("/");
  return { slug: key.slice(0, at), lesson: key.slice(at + 1) };
}

function clearErrorChange(entry: CanvasLessonEntry): CanvasLessonEntry {
  if (entry.finish === undefined || entry.finish.error === undefined) return entry;
  const finish = { ...entry.finish };
  delete finish.error;
  return { ...entry, finish };
}

function removeFinishChange(entry: CanvasLessonEntry): CanvasLessonEntry {
  if (entry.finish === undefined) return entry;
  const next = { ...entry };
  delete next.finish;
  return next;
}

function errorMessageChange(reason: string): (entry: CanvasLessonEntry) => CanvasLessonEntry {
  return (entry) => {
    if (entry.finish === undefined) return entry;
    return { ...entry, finish: { ...entry.finish, error: reason } };
  };
}

async function patchQuietly(
  canvasId: string,
  key: string,
  change: (entry: CanvasLessonEntry) => CanvasLessonEntry,
  deps: FinishDeps,
): Promise<void> {
  try {
    await deps.patchLesson(canvasId, key, change);
  } catch (error) {
    deps.notify(reasonOf(error));
  }
}

async function startWrite(
  canvasId: string,
  key: string,
  record: string,
  deps: FinishDeps,
): Promise<void> {
  const sk = stateKey(canvasId, key);
  setPhase(sk, "writing", null);
  let reply: BackgroundReply;
  try {
    reply = await deps.background({ canvasId, key, record, action: "write" });
  } catch (error) {
    reply = { ok: false, error: reasonOf(error) };
  }
  if (getFinishState(canvasId, key).phase !== "writing") return;
  if (reply.ok) {
    setPhase(sk, "written", null);
    await patchQuietly(canvasId, key, clearErrorChange, deps);
    return;
  }
  setPhase(sk, "failed", reply.error);
  await patchQuietly(canvasId, key, errorMessageChange(reply.error), deps);
}

export async function finishLesson(
  canvasId: string,
  key: string,
  stopTeaching: () => void | Promise<void>,
  deps: FinishDeps,
): Promise<void> {
  const sk = stateKey(canvasId, key);
  const current = getFinishState(canvasId, key);
  if (current.phase === "starting" || current.phase === "writing" || current.phase === "undoing") return;
  setPhase(sk, "starting", null);
  try {
    await stopTeaching();
    const doc = await deps.readDoc(canvasId);
    const { slug, lesson } = partsOf(key);
    const result = await deps.finish({
      slug,
      lesson,
      unanswered: !lessonContentOf(doc, key).answered,
    });
    if (!result.ok) {
      deps.notify(result.error);
      setPhase(sk, "none", null);
      return;
    }
    const at = deps.now();
    await deps.patchLesson(canvasId, key, (entry) => ({
      ...entry,
      finish: { record: result.record, at, undoable: result.undoable },
    }));
    await startWrite(canvasId, key, result.record, deps);
  } catch (error) {
    deps.notify(reasonOf(error));
    setPhase(sk, "none", null);
  }
}

export async function retryFinish(canvasId: string, key: string, deps: FinishDeps): Promise<void> {
  if (getFinishState(canvasId, key).phase !== "failed") return;
  let doc: CanvasDoc;
  try {
    doc = await deps.readDoc(canvasId);
  } catch (error) {
    deps.notify(reasonOf(error));
    return;
  }
  const record = doc.xuegen.lessons?.[key]?.finish?.record;
  if (record === undefined) return;
  try {
    await deps.patchLesson(canvasId, key, clearErrorChange);
  } catch (error) {
    deps.notify(reasonOf(error));
    return;
  }
  if (getFinishState(canvasId, key).phase !== "failed") return;
  await startWrite(canvasId, key, record, deps);
}

export async function undoFinish(canvasId: string, key: string, deps: FinishDeps): Promise<void> {
  const sk = stateKey(canvasId, key);
  const current = getFinishState(canvasId, key);
  if (current.phase !== "writing" && current.phase !== "written" && current.phase !== "failed") return;
  const wasWritten = current.phase === "written";
  let doc: CanvasDoc;
  try {
    doc = await deps.readDoc(canvasId);
  } catch (error) {
    deps.notify(reasonOf(error));
    return;
  }
  const record = doc.xuegen.lessons?.[key]?.finish?.record;
  if (record === undefined) return;
  const again = getFinishState(canvasId, key);
  if (again.phase !== "writing" && again.phase !== "written" && again.phase !== "failed") return;
  setPhase(sk, "undoing", null, current.phase === "failed");
  const { slug } = partsOf(key);
  let stop: BackgroundReply;
  try {
    stop = await deps.background({ canvasId, key, record, action: "stop" });
  } catch (error) {
    stop = { ok: false, error: reasonOf(error) };
  }
  let undone: UnfinishReply;
  try {
    undone = await deps.unfinish({ slug, record });
  } catch (error) {
    undone = { ok: false, error: reasonOf(error) };
  }
  if (undone.ok) {
    await patchQuietly(canvasId, key, removeFinishChange, deps);
    setPhase(sk, "none", null);
    return;
  }
  deps.notify(undone.error);
  if (wasWritten || (stop.ok && stop.state === "written")) {
    setPhase(sk, "written", null);
    return;
  }
  setPhase(sk, "failed", "已停下");
  await patchQuietly(canvasId, key, errorMessageChange("已停下"), deps);
}

async function runCheck(canvasId: string, key: string, deps: FinishDeps): Promise<void> {
  const sk = stateKey(canvasId, key);
  let doc: CanvasDoc;
  try {
    doc = await deps.readDoc(canvasId);
  } catch (error) {
    deps.notify(reasonOf(error));
    return;
  }
  const finish = doc.xuegen.lessons?.[key]?.finish;
  if (finish === undefined) return;
  if (getFinishState(canvasId, key).phase !== "none") return;
  const { slug } = partsOf(key);
  let status: RecordStatusReply;
  try {
    status = await deps.recordStatus({ slug, record: finish.record });
  } catch (error) {
    status = { ok: false, error: reasonOf(error) };
  }
  if (!status.ok) return;
  if (!status.exists) {
    await patchQuietly(canvasId, key, removeFinishChange, deps);
    return;
  }
  if (!status.pending) {
    if (getFinishState(canvasId, key).phase === "none") setPhase(sk, "written", null);
    return;
  }
  let background: BackgroundReply;
  try {
    background = await deps.background({
      canvasId,
      key,
      record: finish.record,
      action: "status",
    });
  } catch (error) {
    background = { ok: false, error: reasonOf(error) };
  }
  if (getFinishState(canvasId, key).phase !== "none") return;
  if (background.ok && background.state === "writing") {
    await startWrite(canvasId, key, finish.record, deps);
    return;
  }
  setPhase(sk, "failed", finish.error ?? "学根中途关掉了");
}

export function checkFinish(canvasId: string, key: string, deps: FinishDeps): Promise<void> {
  const sk = stateKey(canvasId, key);
  if (getFinishState(canvasId, key).phase !== "none") return Promise.resolve();
  const existing = checking.get(sk);
  if (existing !== undefined) return existing;
  const task = runCheck(canvasId, key, deps).finally(() => {
    checking.delete(sk);
  });
  checking.set(sk, task);
  return task;
}

export function resetFinishStore(): void {
  states.clear();
  checking.clear();
  emit();
}
