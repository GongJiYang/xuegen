import type { MaterialSplitReply, MaterialSplitRequest } from "@shared/material-split.js";
import { send, subscribe } from "../client.js";
import { waitForCanvasWrites } from "./write-gate.js";

let counter = 0;

export async function requestMaterialSplit(
  canvasId: string,
  nodeId: string,
  timeoutMs = 180000,
): Promise<MaterialSplitReply> {
  await waitForCanvasWrites(canvasId);
  const requestId = `ms-${Date.now()}-${counter++}`;
  const request: MaterialSplitRequest = { type: "material-split", requestId, canvasId, nodeId };
  return new Promise((resolve) => {
    let done = false;
    const finish = (reply: MaterialSplitReply): void => {
      if (done) return;
      done = true;
      unsubscribe();
      clearTimeout(timer);
      resolve(reply);
    };
    const unsubscribe = subscribe((event) => {
      if (event.type === "material-split-reply" && event.requestId === requestId) finish(event);
    });
    const timer = setTimeout(
      () => finish({ type: "material-split-reply", requestId, ok: false, error: "拆目录超时" }),
      timeoutMs,
    );
    send(request);
  });
}
