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
import {
  FIND_CARD_WIDTH,
  FIND_ITEMS_TOTAL_MAX,
  findExcludeOf,
  findKeyOf,
  findPlacement,
  findSourceTitle,
  mergeFindItems,
} from "./find-view.js";
import { cancelFindRequest, resetFindRequests, sendFindRequest } from "./find-transport.js";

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
  height: number;
  status: FindStatus;
  requestId: string | null;
  direction: FindDirection | null;
  note: string;
  items: FindItem[];
  error: string | null;
  addStates: Record<string, FindAddState>;
  requestView: CanvasView | null;
  settleSeq: number;
  ackedSeq: number;
}

const states = new Map<string, FindEntryState>();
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

function handleReply(key: string, reply: CanvasFindReply): void {
  const current = states.get(key);
  if (current === undefined || current.requestId !== reply.requestId) return;
  if (reply.ok) {
    const base = current.mode === "more" ? current.items : [];
    const items = mergeFindItems(base, reply.items);
    states.set(key, {
      ...current,
      status: "ok",
      requestId: null,
      direction: reply.direction,
      note: reply.note,
      items,
      error: null,
      exclude: [],
      settleSeq: current.settleSeq + 1,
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

function sendForEntry(entry: FindEntryState, view?: CanvasView | undefined): FindEntryState {
  const requestId = nextRequestId();
  const next: FindEntryState = {
    ...entry,
    requestId,
    status: "pending",
    error: null,
    requestView: view ?? entry.requestView,
  };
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
  sendFindRequest(next.key, request, (reply) => handleReply(next.key, reply));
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
  const key = findKeyOf(input.canvasId, input.nodeId);
  const sourceTitle = findSourceTitle(input.doc, input.nodeId);
  const existing = states.get(key);
  if (existing !== undefined) {
    if (text === "") return key;
    if (existing.text === text && (existing.status === "pending" || (existing.status === "ok" && existing.items.length > 0))) return key;
    const replaced: FindEntryState = {
      ...existing,
      sourceTitle,
      text,
      prefer: input.prefer ?? "auto",
      mode: "new",
      exclude: [],
      direction: null,
      note: "",
      items: [],
      error: null,
      requestView: input.view ?? null,
      settleSeq: existing.settleSeq + 1,
    };
    sendForEntry(replaced, input.view);
    return key;
  }
  const point = findPlacement(input);
  const entry: FindEntryState = {
    key,
    canvasId: input.canvasId,
    nodeId: input.nodeId,
    sourceTitle,
    text,
    prefer: input.prefer ?? "auto",
    mode: "new",
    exclude: [],
    x: point.x,
    y: point.y,
    width: FIND_CARD_WIDTH,
    height: 0,
    status: "pending",
    requestId: null,
    direction: null,
    note: "",
    items: [],
    error: null,
    addStates: {},
    requestView: input.view ?? null,
    settleSeq: 1,
    ackedSeq: 0,
  };
  states.set(key, entry);
  sendForEntry(entry, input.view);
  return key;
}

export function stopFind(key: string): void {
  cancelFindRequest(key);
  if (!states.delete(key)) return;
  emit();
}

export function dismissFind(key: string): void {
  stopFind(key);
}

export function retryFind(key: string, view?: CanvasView | undefined): void {
  const current = states.get(key);
  if (current === undefined) return;
  sendForEntry(current, view);
}

export function moreFind(key: string, view?: CanvasView | undefined): void {
  const current = states.get(key);
  if (current === undefined || current.status === "pending") return;
  if (current.items.length >= FIND_ITEMS_TOTAL_MAX) return;
  const exclude = findExcludeOf(current.items);
  sendForEntry(
    {
      ...current,
      mode: "more",
      prefer: current.direction ?? current.prefer,
      exclude,
    },
    view,
  );
}

export function switchFind(key: string, view?: CanvasView | undefined): void {
  const current = states.get(key);
  if (current === undefined || current.status === "pending") return;
  const target: FindDirection = current.direction === "paper" ? "article" : "paper";
  sendForEntry(
    {
      ...current,
      mode: "new",
      prefer: target,
      exclude: [],
    },
    view,
  );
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

export function setFindHeight(key: string, height: number): void {
  const current = states.get(key);
  if (current === undefined) return;
  const next = Math.max(0, Math.round(height));
  if (current.height === next) return;
  states.set(key, { ...current, height: next });
  emit();
}

export function ackFindSettle(key: string, seq: number): void {
  const current = states.get(key);
  if (current === undefined || current.ackedSeq >= seq) return;
  states.set(key, { ...current, ackedSeq: seq });
}

export function setFindRequestView(key: string, view: CanvasView): void {
  const current = states.get(key);
  if (current === undefined) return;
  states.set(key, { ...current, requestView: view });
}

export function beginFindAdd(key: string, addKey: string, replaceAdded = false): boolean {
  const current = states.get(key);
  if (current === undefined) return false;
  const existing = current.addStates[addKey];
  if (existing?.status === "adding") return false;
  if (existing?.status === "added" && !replaceAdded) return false;
  states.set(key, {
    ...current,
    addStates: { ...current.addStates, [addKey]: { status: "adding" } },
  });
  emit();
  return true;
}

export function finishFindAdd(key: string, addKey: string, nodeId: string): void {
  const current = states.get(key);
  if (current === undefined) return;
  states.set(key, {
    ...current,
    addStates: { ...current.addStates, [addKey]: { status: "added", nodeId } },
  });
  emit();
}

export function failFindAdd(key: string, addKey: string, error: string): void {
  const current = states.get(key);
  if (current === undefined) return;
  states.set(key, {
    ...current,
    addStates: { ...current.addStates, [addKey]: { status: "failed", error } },
  });
  emit();
}

export function resetFindStore(): void {
  resetFindRequests();
  states.clear();
  version += 1;
  for (const listener of [...listeners]) listener();
}
