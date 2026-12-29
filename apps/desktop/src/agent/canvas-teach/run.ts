import type { CanvasTeachReply, CanvasTeachRequest } from "../../shared/canvas-teach.js";
import type { CanvasTeachDeps } from "./deps.js";
import { runOperation } from "./operation.js";

export type { CanvasTeachDeps } from "./deps.js";

type WorkAction = "next" | "prepare";

interface ActiveEntry {
  kind: WorkAction;
  promise: Promise<CanvasTeachReply>;
  stopRequested: boolean;
}

const activeByKey = new Map<string, ActiveEntry>();

function joinActive(
  request: CanvasTeachRequest,
  existing: ActiveEntry,
  deps: CanvasTeachDeps,
): Promise<CanvasTeachReply> {
  return existing.promise.then((active) => {
    if (request.action === "next" && existing.kind === "prepare") {
      return runCanvasTeach({ ...request, action: "next" }, deps);
    }
    if (active.ok) {
      if (request.action === existing.kind && active.nodeId !== undefined) {
        return {
          type: "canvas-teach-reply",
          requestId: request.requestId,
          ok: true,
          nodeId: active.nodeId,
          done: active.done,
        };
      }
      return { type: "canvas-teach-reply", requestId: request.requestId, ok: true, done: active.done };
    }
    return { type: "canvas-teach-reply", requestId: request.requestId, ok: false, error: active.error };
  });
}

function stopReply(request: CanvasTeachRequest): CanvasTeachReply {
  return { type: "canvas-teach-reply", requestId: request.requestId, ok: true, done: false };
}

export async function runCanvasTeach(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
): Promise<CanvasTeachReply> {
  const key = `${request.canvasId}\u0000${request.materialId}\u0000${request.sectionId}`;
  if (request.action === "stop") {
    const active = activeByKey.get(key);
    if (active !== undefined && active.kind === "next") active.stopRequested = true;
    return stopReply(request);
  }
  const existing = activeByKey.get(key);
  if (existing !== undefined) {
    if (request.action === "next" && existing.kind === "next" && existing.stopRequested) {
      existing.stopRequested = false;
    }
    return joinActive(request, existing, deps);
  }
  let resolveEntry: (reply: CanvasTeachReply) => void = () => {};
  const entry: ActiveEntry = {
    kind: request.action,
    promise: new Promise<CanvasTeachReply>((resolvePromise) => {
      resolveEntry = resolvePromise;
    }),
    stopRequested: false,
  };
  activeByKey.set(key, entry);
  let reply: CanvasTeachReply;
  try {
    reply = await runOperation(request, deps, { stopped: () => entry.stopRequested });
  } catch (error) {
    reply = {
      type: "canvas-teach-reply",
      requestId: request.requestId,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  if (activeByKey.get(key) === entry) activeByKey.delete(key);
  resolveEntry(reply);
  return reply;
}
