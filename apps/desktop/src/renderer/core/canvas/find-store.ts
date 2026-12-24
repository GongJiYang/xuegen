import { useSyncExternalStore } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type {
  CanvasFindReply,
  CanvasFindRequest,
  FindDirection,
  FindItem,
  FindPrefer,
} from "@shared/canvas-find.js";
import type { CanvasView } from "../lesson-canvas/viewport.js";
import * as client from "../client.js";
import {
  FIND_CARD_WIDTH,
  FIND_ITEMS_TOTAL_MAX,
  findExcludeOf,
  findKeyOf,
  findPlacement,
  findSourceTitle,
} from "./find-view.js";

export type FindStatus = "pending" | "ok" | "no-key" | "not-ready" | "failed";
export type FindAddState =
  | { status: "adding" }
  | { status: "added"; nodeId: string }
  | { status: "failed"; error: string };

export interface FindEntryState {
  key: string;
  canvasId: string;
  nodeId: string | null;
  sourceTitle: string | null;
  text: string;
  prefer: FindPrefer;
  mode: "new" | "more";
  exclude: string[];
  x: number;
  y: number;
  width: number;
  status: FindStatus;
  requestId: string | null;
  direction: FindDirection | null;
  note: string;
  items: FindItem[];
  error: string | null;
  addStates: Record<string, FindAddState>;
}

const states = new Map<string, FindEntryState>();
const unsubs = new Map<string, () => void>();
const listeners = new Set<() => void>();
let version = 0;
let counter = 0;

function emit(): void {
  version += 1;
  for (const listener of [...listeners]) listener();
}

export function subscribeFind(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function findVersion(): number {
  return version;
}

export function useFindVersion(): number {
  return useSyncExternalStore(subscribeFind, findVersion, findVersion);
}

export function getFindEntries(): readonly FindEntryState[] {
  return [...states.values()];
}

export function getFindEntry(key: string): FindEntryState | undefined {
  return states.get(key);
}

function cleanupFor(key: string): void {
  const unsubscribe = unsubs.get(key);
  if (unsubscribe === undefined) return;
  unsubs.delete(key);
  unsubscribe();
}

function sendRequest(
  key: string,
  request: CanvasFindRequest,
  onReply: (reply: CanvasFindReply) => void,
): void {
  cleanupFor(key);
  let unsubscribe = (): void => undefined;
  const cleanup = (): void => {
    unsubscribe();
    if (unsubs.get(key) === cleanup) unsubs.delete(key);
  };
  unsubscribe = client.subscribe((event) => {
    if (event.type !== "canvas-find-reply" || event.requestId !== request.requestId) return;
    cleanup();
    onReply(event);
  });
  unsubs.set(key, cleanup);
  client.send(request);
}

function identifiersOf(item: FindItem): string[] {
  return [item.id, item.url, item.file, item.nodeId].filter(
    (value): value is string => value !== undefined && value !== "",
  );
}

function mergeItems(base: readonly FindItem[], added: readonly FindItem[]): FindItem[] {
  const out = [...base];
  const seen = new Set(base.flatMap(identifiersOf));
  for (const item of added) {
    if (out.length >= FIND_ITEMS_TOTAL_MAX) break;
    const keys = identifiersOf(item);
    if (keys.some((key) => seen.has(key))) continue;
    for (const key of keys) seen.add(key);
    out.push(item);
  }
  return out;
}

function handleReply(key: string, reply: CanvasFindReply): void {
  const current = states.get(key);
  if (current === undefined || current.requestId !== reply.requestId) return;
  if (reply.ok) {
    const base = current.mode === "more" ? current.items : [];
    const items = mergeItems(base, reply.items);
    states.set(key, {
      ...current,
      status: "ok",
      requestId: null,
      direction: reply.direction,
      note: reply.note,
      items,
      error: null,
      exclude: [],
      addStates: current.mode === "more" ? current.addStates : {},
    });
    emit();
    return;
  }
  states.set(key, {
    ...current,
    status: reply.code,
    requestId: null,
    error: reply.error,
  });
  emit();
}

function nextRequestId(): string {
  counter += 1;
  return `cf-${Date.now()}-${counter}`;
}

function sendForEntry(entry: FindEntryState): FindEntryState {
  const requestId = nextRequestId();
  const next: FindEntryState = { ...entry, requestId, status: "pending", error: null };
  states.set(entry.key, next);
  emit();
  const request: CanvasFindRequest = {
    type: "canvas-find",
    requestId,
    canvasId: next.canvasId,
    nodeId: next.nodeId,
    text: next.text,
    prefer: next.prefer,
    exclude: next.exclude,
  };
  sendRequest(next.key, request, (reply) => handleReply(next.key, reply));
  return next;
}

export function startFind(input: {
  canvasId: string;
  doc: CanvasDoc;
  nodeId: string | null;
  text: string;
  prefer?: FindPrefer | undefined;
  view?: CanvasView | undefined;
  viewport?: { w: number; h: number } | undefined;
}): string | null {
  const text = input.text.trim();
  if (input.nodeId === null && text === "") return null;
  const key = findKeyOf(input.canvasId, input.nodeId, text);
  if (states.has(key)) return key;
  const point = findPlacement({
    doc: input.doc,
    nodeId: input.nodeId,
    view: input.view,
    viewport: input.viewport,
  });
  const entry: FindEntryState = {
    key,
    canvasId: input.canvasId,
    nodeId: input.nodeId,
    sourceTitle: findSourceTitle(input.doc, input.nodeId),
    text,
    prefer: input.prefer ?? "auto",
    mode: "new",
    exclude: [],
    x: point.x,
    y: point.y,
    width: FIND_CARD_WIDTH,
    status: "pending",
    requestId: null,
    direction: null,
    note: "",
    items: [],
    error: null,
    addStates: {},
  };
  states.set(key, entry);
  sendForEntry(entry);
  return key;
}

export function stopFind(key: string): void {
  cleanupFor(key);
  if (!states.delete(key)) return;
  emit();
}

export function dismissFind(key: string): void {
  stopFind(key);
}

export function retryFind(key: string): void {
  const current = states.get(key);
  if (current === undefined) return;
  sendForEntry(current);
}

export function moreFind(key: string): void {
  const current = states.get(key);
  if (current === undefined || current.status === "pending") return;
  if (current.items.length >= FIND_ITEMS_TOTAL_MAX) return;
  const exclude = findExcludeOf(current.items);
  sendForEntry({
    ...current,
    mode: "more",
    prefer: current.direction ?? current.prefer,
    exclude,
  });
}

export function switchFind(key: string): void {
  const current = states.get(key);
  if (current === undefined || current.status === "pending") return;
  const target: FindDirection = current.direction === "paper" ? "article" : "paper";
  sendForEntry({
    ...current,
    mode: "new",
    prefer: target,
    exclude: [],
  });
}

export function moveFind(key: string, x: number, y: number): void {
  const current = states.get(key);
  if (current === undefined) return;
  const nextX = Math.round(x);
  const nextY = Math.round(y);
  if (current.x === nextX && current.y === nextY) return;
  states.set(key, { ...current, x: nextX, y: nextY });
  emit();
}

export function beginFindAdd(key: string, itemId: string): boolean {
  const current = states.get(key);
  if (current === undefined) return false;
  const existing = current.addStates[itemId];
  if (existing?.status === "adding" || existing?.status === "added") return false;
  states.set(key, {
    ...current,
    addStates: { ...current.addStates, [itemId]: { status: "adding" } },
  });
  emit();
  return true;
}

export function finishFindAdd(key: string, itemId: string, nodeId: string): void {
  const current = states.get(key);
  if (current === undefined) return;
  states.set(key, {
    ...current,
    addStates: { ...current.addStates, [itemId]: { status: "added", nodeId } },
  });
  emit();
}

export function failFindAdd(key: string, itemId: string, error: string): void {
  const current = states.get(key);
  if (current === undefined) return;
  states.set(key, {
    ...current,
    addStates: { ...current.addStates, [itemId]: { status: "failed", error } },
  });
  emit();
}

export function resetFindStore(): void {
  for (const unsubscribe of [...unsubs.values()]) unsubscribe();
  unsubs.clear();
  states.clear();
  version += 1;
  for (const listener of [...listeners]) listener();
}
