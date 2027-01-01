import { useSyncExternalStore } from "react";
import type {
  CanvasDoc,
  CanvasFreeSection,
  CanvasLessonAssign,
  CanvasLessonEntry,
  CanvasPatch,
} from "@shared/canvas-doc.js";

export type FinishPhase = "none" | "starting" | "writing" | "written" | "failed" | "undoing";

export interface FinishState {
  phase: FinishPhase;
  error: string | null;
  retryable?: boolean;
  partial?: true;
}

export interface AssignUndoContext extends CanvasLessonAssign {
  from: CanvasFreeSection;
}

export interface FinishDeps {
  readDoc(canvasId: string): Promise<CanvasDoc>;
  patchLesson(
    canvasId: string,
    key: string,
    change: (entry: CanvasLessonEntry) => CanvasLessonEntry,
    extra?: (doc: CanvasDoc, next: CanvasLessonEntry) => Partial<CanvasPatch> | null,
  ): Promise<void>;
  assignSection?(input: {
    canvasId: string;
    course: string;
    lesson: string;
  }): Promise<{ ok: true; key: string; from: CanvasFreeSection } | { ok: false; error: string }>;
  unassignSection?(input: {
    canvasId: string;
    course: string;
    lesson: string;
    from: CanvasFreeSection;
    learning: string | null;
    previous: CanvasLessonEntry | null;
    cards: string[];
  }): Promise<{ ok: true } | { ok: false; error: string }>;
  clearFree?(canvasId: string): Promise<{ ok: true } | { ok: false; error: string }>;
  finish(input: {
    slug: string;
    lesson: string;
    unanswered: boolean;
    left?: string;
    partial?: true;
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

export const EMPTY_STATE: FinishState = { phase: "none", error: null };

const states = new Map<string, FinishState>();
const listeners = new Set<() => void>();

export function stateKey(canvasId: string, key: string): string {
  return `${canvasId}\u0000${key}`;
}

export function emit(): void {
  for (const listener of [...listeners]) listener();
}

function subscribeFinish(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function hasBusyFinish(canvasId: string): boolean {
  const prefix = `${canvasId}\u0000`;
  for (const [key, state] of states) {
    if (!key.startsWith(prefix)) continue;
    if (state.phase === "starting" || state.phase === "writing" || state.phase === "undoing") return true;
  }
  return false;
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

export function setPhase(
  sk: string,
  phase: FinishPhase,
  error: string | null,
  retryable?: boolean,
): void {
  const partial =
    phase === "starting" || phase === "none" ? undefined : states.get(sk)?.partial;
  const next: FinishState =
    retryable === undefined ? { phase, error } : { phase, error, retryable };
  if (partial === true) next.partial = true;
  states.set(sk, next);
  emit();
}

export function markPartial(sk: string): void {
  const current = states.get(sk);
  if (current === undefined || current.partial === true) return;
  states.set(sk, { ...current, partial: true });
  emit();
}

export function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function partsOf(key: string): { slug: string; lesson: string } {
  const at = key.indexOf("/");
  return { slug: key.slice(0, at), lesson: key.slice(at + 1) };
}

export function clearErrorChange(entry: CanvasLessonEntry): CanvasLessonEntry {
  if (entry.finish === undefined || entry.finish.error === undefined) return entry;
  const finish = { ...entry.finish };
  delete finish.error;
  return { ...entry, finish };
}

export function removeFinishChange(entry: CanvasLessonEntry): CanvasLessonEntry {
  if (entry.finish === undefined) return entry;
  const next = { ...entry };
  delete next.finish;
  return next;
}

export function errorMessageChange(reason: string): (entry: CanvasLessonEntry) => CanvasLessonEntry {
  return (entry) => {
    if (entry.finish === undefined) return entry;
    return { ...entry, finish: { ...entry.finish, error: reason } };
  };
}

export async function patchQuietly(
  canvasId: string,
  key: string,
  change: (entry: CanvasLessonEntry) => CanvasLessonEntry,
  deps: FinishDeps,
  extra?: (doc: CanvasDoc, next: CanvasLessonEntry) => Partial<CanvasPatch> | null,
): Promise<void> {
  try {
    await deps.patchLesson(canvasId, key, change, extra);
  } catch (error) {
    deps.notify(reasonOf(error));
  }
}

export async function startWrite(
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

export function resetFinishCore(): void {
  states.clear();
  emit();
}

export function cardsOfFree(doc: CanvasDoc, free: CanvasFreeSection): string[] {
  const cards: string[] = [];
  for (const node of doc.nodes) {
    if (node.xuegen.kind !== "card") continue;
    const source = node.xuegen.source as { material?: unknown; section?: unknown } | undefined;
    if (source?.material !== free.material || source?.section !== free.section) continue;
    if (typeof node.xuegen.lesson === "string" && node.xuegen.lesson !== "") continue;
    cards.push(node.id);
  }
  return cards;
}
