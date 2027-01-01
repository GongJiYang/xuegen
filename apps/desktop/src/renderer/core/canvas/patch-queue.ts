import { applyCanvasPatch, type CanvasDoc, type CanvasNodePatch, type CanvasPatch } from "@shared/canvas-doc.js";

export const TEXT_PATCH_DELAY_MS = 500;

export type PatchKind = "position" | "text" | "other";

export interface QueuedPatch {
  patch: CanvasPatch;
  kind: PatchKind;
}

function onlySetNodes(patch: CanvasPatch): CanvasNodePatch[] | null {
  const keys = Object.keys(patch).filter((key) => key !== "quiet" && (patch as Record<string, unknown>)[key] !== undefined);
  if (keys.length !== 1 || keys[0] !== "setNodes") return null;
  const list = patch.setNodes;
  if (!Array.isArray(list) || list.length === 0) return null;
  return list;
}

function fieldsOf(node: CanvasNodePatch): string[] {
  return Object.keys(node).filter((key) => key !== "id" && node[key] !== undefined);
}

export function classifyPatch(patch: CanvasPatch): PatchKind {
  const nodes = onlySetNodes(patch);
  if (nodes === null) return "other";
  const fields = nodes.flatMap(fieldsOf);
  if (fields.length === 0) return "other";
  if (fields.every((key) => key === "x" || key === "y" || key === "width" || key === "height")) return "position";
  if (fields.every((key) => key === "text" || key === "width" || key === "height")) return "text";
  return "other";
}

function mergeKey(entry: QueuedPatch): string | null {
  if (entry.kind !== "position" && entry.kind !== "text") return null;
  const nodes = onlySetNodes(entry.patch);
  if (nodes === null || nodes.length !== 1) return null;
  const id = nodes[0]?.id;
  return typeof id === "string" ? id : null;
}

export function enqueuePatch(queue: readonly QueuedPatch[], patch: CanvasPatch): QueuedPatch[] {
  const entry: QueuedPatch = { patch, kind: classifyPatch(patch) };
  const key = mergeKey(entry);
  if (key === null) return [...queue, entry];
  const next = [...queue];
  if (entry.kind === "position") {
    for (let index = next.length - 1; index >= 0; index -= 1) {
      const existing = next[index];
      if (existing === undefined || existing.kind !== "position") break;
      if (mergeKey(existing) === key) {
        next.splice(index, 1);
        break;
      }
    }
    next.push(entry);
    return next;
  }
  const last = next[next.length - 1];
  if (last !== undefined && last.kind === "text" && mergeKey(last) === key) {
    next[next.length - 1] = entry;
    return next;
  }
  next.push(entry);
  return next;
}

export function prependPatch(queue: readonly QueuedPatch[], patch: CanvasPatch): QueuedPatch[] {
  return [{ patch, kind: classifyPatch(patch) }, ...queue];
}

export function replayPatches(doc: CanvasDoc, patches: readonly CanvasPatch[], now: string): CanvasDoc {
  let current = doc;
  for (const patch of patches) {
    const result = applyCanvasPatch(current, patch, now);
    if (result.ok) current = result.doc;
  }
  return current;
}

export interface PendingPatchesResult {
  doc: CanvasDoc;
  accepted: QueuedPatch[];
  problem: string | null;
}

export function applyPendingPatches(
  doc: CanvasDoc,
  patches: readonly CanvasPatch[],
  now: string,
): PendingPatchesResult {
  let current = doc;
  const accepted: QueuedPatch[] = [];
  let problem: string | null = null;
  for (const patch of patches) {
    const result = applyCanvasPatch(current, patch, now);
    if (!result.ok) {
      problem = result.reason;
      continue;
    }
    if (!result.changed) continue;
    current = result.doc;
    accepted.push({ patch, kind: classifyPatch(patch) });
  }
  return { doc: current, accepted, problem };
}
