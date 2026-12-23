import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import { TEACH_CARD_WIDTH } from "@shared/canvas-teach.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { materialKindOf, materialOf, sectionRange } from "../../core/canvas/material-view.js";
import {
  sectionCards,
  teachPlacementForSection,
} from "../../core/canvas/teach-view.js";
import {
  getAllTeachRequests,
  teachKeyParts,
} from "../../core/canvas/teach-store.js";

export interface TeachSkeletonView {
  key: string;
  materialId: string;
  sectionId: string;
  sectionTitle: string;
  x: number;
  y: number;
  width: number;
  n: number;
  phaseText: string | null;
  error: string | null;
}

function materialNodeById(doc: CanvasDoc, id: string): CanvasDocNode | undefined {
  return doc.nodes.find((node) => node.id === id && materialOf(node) !== null);
}

export function buildTeachSkeletons(doc: CanvasDoc, canvasId: string): TeachSkeletonView[] {
  const out: TeachSkeletonView[] = [];
  for (const entry of getAllTeachRequests()) {
    const state = entry.state;
    if (!state.skeleton) continue;
    if (!state.pendingNext && state.error === null) continue;
    const parts = teachKeyParts(entry.key);
    if (parts === null || parts.canvasId !== canvasId) continue;
    const materialNode = materialNodeById(doc, parts.materialId);
    if (materialNode === undefined) continue;
    const material = materialOf(materialNode);
    if (material === null) continue;
    const section = material.sections.find((item) => item.id === parts.sectionId);
    if (section === undefined) continue;
    const cards = sectionCards(doc, parts.materialId, parts.sectionId);
    const n = cards.length + 1;
    const placement = teachPlacementForSection(doc, materialNode, parts.sectionId, n);
    const range = sectionRange(section, material.format);
    const kind = materialKindOf(material);
    out.push({
      key: entry.key,
      materialId: parts.materialId,
      sectionId: parts.sectionId,
      sectionTitle: section.title,
      x: placement.x,
      y: placement.y,
      width: TEACH_CARD_WIDTH,
      n,
      phaseText:
        state.error !== null
          ? null
          : state.phase === "writing"
            ? canvasStrings.teachWriting(n)
            : canvasStrings.teachReading(range, kind),
      error: state.error,
    });
  }
  return out;
}
