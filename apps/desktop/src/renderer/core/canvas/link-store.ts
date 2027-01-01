import { useSyncExternalStore } from "react";
import type { CanvasLinkReply, CanvasLinkRequest } from "@shared/canvas-link.js";
import * as client from "../client.js";
import { sendAfterCanvasWrites } from "./write-gate.js";

export interface LinkArrival {
  canvasId: string;
  edgeId: string;
  seq: number;
}

const sent = new Set<string>();
const arrivals: LinkArrival[] = [];
const listeners = new Set<() => void>();
const activeUnsubs = new Set<() => void>();
let version = 0;
let counter = 0;
let arrivalSeq = 0;

function emit(): void {
  version += 1;
  for (const listener of [...listeners]) listener();
}

function linkKey(canvasId: string, nodeId: string): string {
  return `${canvasId}\u0000${nodeId}`;
}

export function subscribeLink(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function linkVersion(): number {
  return version;
}

export function useLinkVersion(): number {
  return useSyncExternalStore(subscribeLink, linkVersion, linkVersion);
}

export function getLinkArrivals(): readonly LinkArrival[] {
  return [...arrivals];
}

function sendRequest(
  request: CanvasLinkRequest,
  onReply: (reply: CanvasLinkReply) => void,
): void {
  let unsubscribe = (): void => undefined;
  const cleanup = (): void => {
    unsubscribe();
    activeUnsubs.delete(cleanup);
  };
  unsubscribe = client.subscribe((event) => {
    if (event.type !== "canvas-link-reply" || event.requestId !== request.requestId) return;
    cleanup();
    onReply(event);
  });
  activeUnsubs.add(cleanup);
  sendAfterCanvasWrites(request.canvasId, () => client.send(request));
}

export function startLink(input: { canvasId: string; nodeId: string }): void {
  const key = linkKey(input.canvasId, input.nodeId);
  if (sent.has(key)) return;
  sent.add(key);
  counter += 1;
  const requestId = `cl-${Date.now()}-${counter}`;
  const request: CanvasLinkRequest = {
    type: "canvas-link",
    requestId,
    canvasId: input.canvasId,
    nodeId: input.nodeId,
  };
  sendRequest(request, (reply) => {
    if (!reply.ok || reply.edgeId === null) return;
    arrivalSeq += 1;
    arrivals.push({ canvasId: input.canvasId, edgeId: reply.edgeId, seq: arrivalSeq });
    emit();
  });
}

export function resetLinkStore(): void {
  for (const unsubscribe of [...activeUnsubs]) unsubscribe();
  activeUnsubs.clear();
  sent.clear();
  arrivals.length = 0;
  version += 1;
  for (const listener of [...listeners]) listener();
}
