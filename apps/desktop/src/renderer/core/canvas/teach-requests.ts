import type { CanvasTeachReply, CanvasTeachRequest } from "@shared/canvas-teach.js";
import * as client from "../client.js";
import { sendAfterCanvasWrites } from "./write-gate.js";

const activeUnsubs = new Set<() => void>();
let counter = 0;

export function teachRequestId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}`;
}

export function sendTeachRequest(
  request: CanvasTeachRequest,
  onReply?: (reply: CanvasTeachReply) => void,
): void {
  if (onReply === undefined) {
    sendAfterCanvasWrites(request.canvasId, () => client.send(request));
    return;
  }
  let unsubscribe = (): void => undefined;
  const cleanup = (): void => {
    unsubscribe();
    activeUnsubs.delete(cleanup);
  };
  unsubscribe = client.subscribe((event) => {
    if (event.type !== "canvas-teach-reply" || event.requestId !== request.requestId) return;
    cleanup();
    onReply(event);
  });
  activeUnsubs.add(cleanup);
  sendAfterCanvasWrites(request.canvasId, () => client.send(request));
}

export function resetTeachRequests(): void {
  for (const unsubscribe of [...activeUnsubs]) unsubscribe();
  activeUnsubs.clear();
}
