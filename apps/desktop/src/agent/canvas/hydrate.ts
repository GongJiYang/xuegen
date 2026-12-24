import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import {
  conceptBodyFromMarkdown,
  isConceptNode,
  isConceptPath,
} from "../../shared/canvas-concept.js";

function readConceptText(vault: string, node: CanvasDocNode): string {
  const path = node.xuegen.kind === "concept" && isConceptPath(node.xuegen.path)
    ? node.xuegen.path
    : node.file;
  if (!isConceptPath(path)) return "";
  try {
    return conceptBodyFromMarkdown(readFileSync(join(vault, path), "utf8"));
  } catch {
    return "";
  }
}

export function hydrateConcepts(vault: string, doc: CanvasDoc): CanvasDoc {
  let changed = false;
  const nodes = doc.nodes.map((node) => {
    if (!isConceptNode(node)) return node;
    const text = readConceptText(vault, node);
    if (node.text === text) return node;
    changed = true;
    return { ...node, text };
  });
  return changed ? { ...doc, nodes } : doc;
}
