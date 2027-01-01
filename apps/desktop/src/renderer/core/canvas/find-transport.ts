import type { CanvasFindReply, CanvasFindRequest } from "@shared/canvas-find.js";
import * as client from "../client.js";
import { sendAfterCanvasWrites } from "./write-gate.js";

const unsubs = new Map<string, () => void>();

export function cancelFindRequest(key: string): void {
  const unsubscribe = unsubs.get(key);
  if (unsubscribe === undefined) return;
  unsubs.delete(key);
  unsubscribe();
}

export function resetFindRequests(): void {
  for (const unsubscribe of [...unsubs.values()]) unsubscribe();
  unsubs.clear();
}

export function sendFindRequest(
  key: string,
  request: CanvasFindRequest,
  onReply: (reply: CanvasFindReply) => void,
): void {
  cancelFindRequest(key);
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
  sendAfterCanvasWrites(request.canvasId, () => client.send(request));
}
