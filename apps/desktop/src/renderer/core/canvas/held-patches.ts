import { applyCanvasPatch, type CanvasDoc, type CanvasDocNode, type CanvasPatch } from "@shared/canvas-doc.js";

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = stable((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export function nodeContentSignature(node: CanvasDocNode): string {
  const { id, type, x, width, color, text, file, url, xuegen } = node;
  return JSON.stringify(stable({ id, type, x, width, color, text, file, url, xuegen }));
}

export function snapshotNodeContent(doc: CanvasDoc): Map<string, string> {
  const out = new Map<string, string>();
  for (const node of doc.nodes) out.set(node.id, nodeContentSignature(node));
  return out;
}

function definedKeys(patch: CanvasPatch): string[] {
  return Object.keys(patch).filter((key) => (patch as Record<string, unknown>)[key] !== undefined);
}

export function isRaiseOnly(patch: CanvasPatch): boolean {
  const keys = definedKeys(patch);
  return keys.length === 1 && keys[0] === "raiseNodes";
}

export function shouldHoldPatch(
  patch: CanvasPatch,
  initial: ReadonlyMap<string, string>,
  doc: CanvasDoc,
): boolean {
  if (isRaiseOnly(patch)) return true;
  if (patch.quiet !== true) return false;
  const keys = definedKeys(patch).filter((key) => key !== "quiet");
  if (keys.length !== 1 || keys[0] !== "setNodes") return false;
  const list = patch.setNodes ?? [];
  if (list.length === 0) return false;
  const byId = new Map(doc.nodes.map((node) => [node.id, node]));
  return list.every((fields) => {
    const node = byId.get(fields.id);
    if (node === undefined) return false;
    return initial.get(fields.id) === nodeContentSignature(node);
  });
}

export function applyHeldPatches(doc: CanvasDoc, held: readonly CanvasPatch[]): CanvasDoc {
  if (held.length === 0) return doc;
  let next = doc;
  for (const patch of held) {
    const result = applyCanvasPatch(next, patch, next.xuegen.updated);
    if (result.ok) next = result.doc;
  }
  if (next === doc) return doc;
  return { ...next, xuegen: doc.xuegen };
}
