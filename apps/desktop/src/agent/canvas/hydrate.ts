import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import {
  conceptBodyFromMarkdown,
  isConceptNode,
  isConceptPath,
} from "../../shared/canvas-concept.js";
import { matchShelfPage, readShelfPage } from "../material/wiki.js";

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

function readPageOffset(vault: string, node: CanvasDocNode): number | undefined {
  if (node.xuegen.kind !== "material" || node.xuegen.format !== "pdf") return undefined;
  const shelf = typeof node.xuegen.shelf === "string" ? node.xuegen.shelf : "";
  const page = shelf === "" ? null : readShelfPage(vault, shelf);
  if (page !== null) return page.pageOffset;
  const file = typeof node.xuegen.file === "string" ? node.xuegen.file : "";
  return file === "" ? undefined : matchShelfPage(vault, file)?.pageOffset;
}

export function hydratePageOffsets(vault: string, doc: CanvasDoc): CanvasDoc {
  let changed = false;
  const nodes = doc.nodes.map((node) => {
    if (node.xuegen.kind !== "material" || node.xuegen.format !== "pdf") return node;
    const offset = readPageOffset(vault, node);
    if (offset === undefined) {
      if (!Object.hasOwn(node.xuegen, "pageOffset")) return node;
      const xuegen = { ...node.xuegen };
      delete xuegen.pageOffset;
      changed = true;
      return { ...node, xuegen };
    }
    if (node.xuegen.pageOffset === offset) return node;
    changed = true;
    return { ...node, xuegen: { ...node.xuegen, pageOffset: offset } };
  });
  return changed ? { ...doc, nodes } : doc;
}

export function hydrateConcepts(vault: string, doc: CanvasDoc): CanvasDoc {
  const withOffsets = hydratePageOffsets(vault, doc);
  let changed = false;
  const nodes = withOffsets.nodes.map((node) => {
    if (!isConceptNode(node)) return node;
    const text = readConceptText(vault, node);
    if (node.text === text) return node;
    changed = true;
    return { ...node, text };
  });
  return changed ? { ...withOffsets, nodes } : withOffsets;
}

export function hydrateCanvas(vault: string, doc: CanvasDoc): CanvasDoc {
  return hydrateConcepts(vault, doc);
}
