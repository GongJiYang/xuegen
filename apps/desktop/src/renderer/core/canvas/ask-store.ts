import { useSyncExternalStore } from "react";
import type { CanvasAskReply, CanvasAskRequest } from "@shared/canvas-ask.js";
import { placeAnswerCard, type AnswerPlacementMove } from "@shared/canvas-answer-placement.js";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import * as client from "../client.js";
import { startLink } from "./link-store.js";
import { sendAfterCanvasWrites } from "./write-gate.js";

export const ASK_SKELETON_HEIGHT = 160;

export interface AskArrival {
  key: string;
  canvasId: string;
  nodeId: string;
  moves: readonly AnswerPlacementMove[];
}

export interface AskEntryState {
  key: string;
  requestId: string;
  canvasId: string;
  nodeId: string | null;
  question: string;
  quote: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  moves: readonly AnswerPlacementMove[];
  status: "pending" | "error";
  error: string | null;
  canLink: () => boolean;
}

const ALWAYS_LINK = (): boolean => true;

const states = new Map<string, AskEntryState>();
const arrivals = new Map<string, AskArrival>();
const listeners = new Set<() => void>();
const activeUnsubs = new Set<() => void>();
let version = 0;
let counter = 0;

function emit(): void {
  version += 1;
  for (const listener of [...listeners]) listener();
}

export function subscribeAsk(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function askVersion(): number {
  return version;
}

export function useAskVersion(): number {
  return useSyncExternalStore(subscribeAsk, askVersion, askVersion);
}

export function getAskEntries(): readonly AskEntryState[] {
  return [...states.values()];
}

export function getAskEntry(key: string): AskEntryState | undefined {
  return states.get(key);
}

export function getAskArrivals(): readonly AskArrival[] {
  return [...arrivals.values()];
}

export function ackAskArrival(key: string): void {
  if (!arrivals.delete(key)) return;
  emit();
}

export function planAskPlacement(
  doc: CanvasDoc,
  nodeId: string | null,
  height = ASK_SKELETON_HEIGHT,
): { x: number; y: number; width: number; height: number; moves: readonly AnswerPlacementMove[] } {
  return placeAnswerCard({ nodes: doc.nodes, askedId: nodeId, height });
}

function sendRequest(
  request: CanvasAskRequest,
  onReply: (reply: CanvasAskReply) => void,
): void {
  let unsubscribe = (): void => undefined;
  const cleanup = (): void => {
    unsubscribe();
    activeUnsubs.delete(cleanup);
  };
  unsubscribe = client.subscribe((event) => {
    if (event.type !== "canvas-ask-reply" || event.requestId !== request.requestId) return;
    cleanup();
    onReply(event);
  });
  activeUnsubs.add(cleanup);
  sendAfterCanvasWrites(request.canvasId, () => client.send(request));
}

function handleReply(key: string, reply: CanvasAskReply): void {
  const current = states.get(key);
  if (current === undefined) return;
  if (reply.ok) {
    states.delete(key);
    arrivals.set(key, {
      key,
      canvasId: current.canvasId,
      nodeId: reply.nodeId,
      moves: current.moves,
    });
    emit();
    if (current.canLink()) startLink({ canvasId: current.canvasId, nodeId: reply.nodeId });
    return;
  }
  states.set(key, { ...current, status: "error", error: reply.error });
  emit();
}

export function startAsk(input: {
  canvasId: string;
  doc: CanvasDoc;
  nodeId: string | null;
  question: string;
  quote?: string | undefined;
  canLink?: (() => boolean) | undefined;
}): string | null {
  const question = input.question.trim();
  if (question === "") return null;
  const quote = input.quote?.trim();
  const placement = planAskPlacement(input.doc, input.nodeId);
  counter += 1;
  const requestId = `ca-${Date.now()}-${counter}`;
  const entry: AskEntryState = {
    key: requestId,
    requestId,
    canvasId: input.canvasId,
    nodeId: input.nodeId,
    question,
    quote: quote === undefined || quote === "" ? null : quote,
    x: placement.x,
    y: placement.y,
    width: placement.width,
    height: placement.height,
    moves: placement.moves,
    status: "pending",
    error: null,
    canLink: input.canLink ?? ALWAYS_LINK,
  };
  states.set(requestId, entry);
  emit();
  const request: CanvasAskRequest = {
    type: "canvas-ask",
    requestId,
    canvasId: input.canvasId,
    nodeId: input.nodeId,
    question,
    ...(entry.quote === null ? {} : { quote: entry.quote }),
  };
  sendRequest(request, (reply) => handleReply(requestId, reply));
  return requestId;
}

export function retryAsk(key: string): void {
  const current = states.get(key);
  if (current === undefined) return;
  counter += 1;
  const requestId = `ca-${Date.now()}-${counter}`;
  states.set(key, { ...current, requestId, status: "pending", error: null });
  emit();
  const request: CanvasAskRequest = {
    type: "canvas-ask",
    requestId,
    canvasId: current.canvasId,
    nodeId: current.nodeId,
    question: current.question,
    ...(current.quote === null ? {} : { quote: current.quote }),
  };
  sendRequest(request, (reply) => handleReply(key, reply));
}

export function dismissAsk(key: string): void {
  if (!states.delete(key)) return;
  emit();
}

export function resetAskStore(): void {
  for (const unsubscribe of [...activeUnsubs]) unsubscribe();
  activeUnsubs.clear();
  states.clear();
  arrivals.clear();
  version += 1;
  for (const listener of [...listeners]) listener();
}

export function askDraftKey(canvasId: string): string {
  return `xuegen.canvas.askDraft.${canvasId}`;
}

export function readAskDraft(canvasId: string): string {
  try {
    return window.localStorage.getItem(askDraftKey(canvasId)) ?? "";
  } catch {
    return "";
  }
}

export function writeAskDraft(canvasId: string, text: string): void {
  try {
    if (text === "") window.localStorage.removeItem(askDraftKey(canvasId));
    else window.localStorage.setItem(askDraftKey(canvasId), text);
  } catch {
    return;
  }
}
