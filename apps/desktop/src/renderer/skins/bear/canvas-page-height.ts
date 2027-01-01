import { useEffect, useMemo, useRef } from "react";
import type { CanvasDoc, CanvasDocNode, CanvasNodePatch } from "@shared/canvas-doc.js";
import { CONCEPT_HEIGHT } from "@shared/canvas-concept.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { pushMovesForHeightChanges, temporaryCardMoves } from "../../core/canvas/card-push.js";

const HEIGHT_TOLERANCE = 8;

interface ConceptPush {
  originalY: number;
  pushedY: number;
}

interface ConceptState {
  open: boolean;
  pending: boolean;
  tracked: Map<string, ConceptPush> | null;
}

interface SeenCard {
  signature: string;
  nodeHeight: number;
  measuredHeight: number | null;
  pending: boolean;
}

function heightSignature(node: CanvasDocNode): string {
  return JSON.stringify([
    node.text ?? "",
    node.xuegen.card ?? null,
    node.xuegen.answer ?? null,
    node.xuegen.summary ?? null,
    node.xuegen.tries ?? null,
    node.xuegen.source ?? null,
    node.xuegen.review ?? null,
  ]);
}

export function useCanvasPageLayoutDoc(
  doc: CanvasDoc,
  measuredSizes: ReadonlyMap<string, CanvasSize>,
  far: boolean,
): CanvasDoc {
  const tempMoves = useMemo(
    () => (far ? new Map<string, number>() : temporaryCardMoves(doc.nodes, measuredSizes)),
    [far, doc.nodes, measuredSizes],
  );
  return useMemo(() => {
    if (tempMoves.size === 0) return doc;
    return {
      ...doc,
      nodes: doc.nodes.map((node) => {
        const y = tempMoves.get(node.id);
        return y === undefined || y === node.y ? node : { ...node, y };
      }),
    };
  }, [doc, tempMoves]);
}

export function pageLayoutSizes(
  far: boolean,
  measured: ReadonlyMap<string, CanvasSize>,
  nodes: readonly CanvasDocNode[],
): ReadonlyMap<string, CanvasSize> {
  if (!far) return measured;
  const next = new Map(measured);
  for (const node of nodes) {
    if (!next.has(node.id)) {
      const height =
        node.xuegen.kind === "concept" && node.xuegen.open !== true ? CONCEPT_HEIGHT : node.height;
      next.set(node.id, { w: node.width, h: height });
    }
  }
  return next;
}

export function useCanvasPageCardHeight({
  doc,
  sizes,
  apply,
  far,
}: {
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  apply: CanvasDocStore["apply"];
  far: boolean;
}): void {
  const seenRef = useRef(new Map<string, SeenCard>());
  const materialRef = useRef(new Set<string>());
  const sentAnswerHeightsRef = useRef(new Map<string, number>());
  const conceptStatesRef = useRef(new Map<string, ConceptState>());
  const foldSentHeightsRef = useRef(new Map<string, number>());

  useEffect(() => {
    if (far) return;
    const patches = new Map<string, CanvasNodePatch>();
    const heightChanges = new Map<string, number>();
    const seen = seenRef.current;
    const sentAnswerHeights = sentAnswerHeightsRef.current;
    const conceptStates = conceptStatesRef.current;
    const foldSentHeights = foldSentHeightsRef.current;
    const present = new Set<string>();
    const expandConcept = (node: CanvasDocNode, height: number, state: ConceptState): void => {
      const moves = pushMovesForHeightChanges(doc.nodes, new Map([[node.id, height]]));
      patches.set(node.id, { ...(patches.get(node.id) ?? { id: node.id }), height });
      const tracked = new Map<string, ConceptPush>();
      for (const [otherId, y] of moves) {
        const other = doc.nodes.find((item) => item.id === otherId);
        if (other === undefined) continue;
        patches.set(otherId, { ...(patches.get(otherId) ?? { id: otherId }), y });
        tracked.set(otherId, { originalY: other.y, pushedY: y });
      }
      state.tracked = tracked;
      state.pending = false;
    };
    for (const node of doc.nodes) {
      if (
        node.xuegen.kind !== "card" &&
        node.xuegen.kind !== "answer" &&
        node.xuegen.kind !== "material" &&
        node.xuegen.kind !== "concept" &&
        node.xuegen.kind !== "fold"
      ) {
        continue;
      }
      const size = sizes.get(node.id);
      if (size === undefined) continue;
      present.add(node.id);
      const height = Math.round(size.h);
      if (node.xuegen.kind === "concept") {
        const open = node.xuegen.open === true;
        const state = conceptStates.get(node.id);
        if (state === undefined) {
          conceptStates.set(node.id, { open, pending: false, tracked: null });
          continue;
        }
        if (state.open !== open) {
          if (open) {
            state.open = true;
            state.pending = true;
            state.tracked = null;
            if (height > CONCEPT_HEIGHT + HEIGHT_TOLERANCE) expandConcept(node, height, state);
          } else {
            state.open = false;
            state.pending = false;
            if (node.height !== CONCEPT_HEIGHT) {
              patches.set(node.id, { ...(patches.get(node.id) ?? { id: node.id }), height: CONCEPT_HEIGHT });
            }
            if (state.tracked !== null) {
              for (const [otherId, entry] of state.tracked) {
                const other = doc.nodes.find((item) => item.id === otherId);
                if (other === undefined) continue;
                if (Math.abs(other.y - entry.pushedY) > 1) continue;
                if (other.y === entry.originalY) continue;
                patches.set(otherId, { ...(patches.get(otherId) ?? { id: otherId }), y: entry.originalY });
              }
              state.tracked = null;
            }
          }
          continue;
        }
        if (state.open && state.pending && height > CONCEPT_HEIGHT + HEIGHT_TOLERANCE) {
          expandConcept(node, height, state);
        }
        continue;
      }
      if (node.xuegen.kind === "fold") {
        if (foldSentHeights.get(node.id) === height) continue;
        foldSentHeights.set(node.id, height);
        if (Math.abs(height - node.height) < HEIGHT_TOLERANCE) continue;
        patches.set(node.id, { ...(patches.get(node.id) ?? { id: node.id }), height });
        heightChanges.set(node.id, height);
        continue;
      }
      if (node.xuegen.kind === "material") {
        if (materialRef.current.has(node.id)) continue;
        materialRef.current.add(node.id);
        if (Math.abs(height - node.height) < HEIGHT_TOLERANCE) continue;
        patches.set(node.id, { id: node.id, height });
        continue;
      }
      if (node.xuegen.kind === "answer") {
        if (Math.abs(height - node.height) >= HEIGHT_TOLERANCE) {
          if (sentAnswerHeights.get(node.id) !== height) {
            sentAnswerHeights.set(node.id, height);
            patches.set(node.id, { id: node.id, height });
            heightChanges.set(node.id, height);
          }
        } else {
          sentAnswerHeights.delete(node.id);
        }
        continue;
      }
      const signature = heightSignature(node);
      const previous = seen.get(node.id);
      if (previous === undefined) {
        seen.set(node.id, { signature, nodeHeight: node.height, measuredHeight: height, pending: false });
        if (Math.abs(height - node.height) >= HEIGHT_TOLERANCE) {
          patches.set(node.id, { id: node.id, height });
          heightChanges.set(node.id, height);
        }
        continue;
      }
      let state = previous;
      if (state.signature !== signature) {
        state = { ...state, signature, nodeHeight: node.height, pending: true };
        seen.set(node.id, state);
      }
      if (state.pending) {
        if (Math.abs(height - node.height) >= HEIGHT_TOLERANCE) {
          patches.set(node.id, { id: node.id, height });
          heightChanges.set(node.id, height);
          seen.set(node.id, { ...state, nodeHeight: node.height, measuredHeight: height, pending: false });
        } else if (state.measuredHeight !== null && height !== state.measuredHeight) {
          seen.set(node.id, { ...state, nodeHeight: node.height, measuredHeight: height, pending: false });
        } else if (state.nodeHeight !== node.height) {
          seen.set(node.id, { ...state, nodeHeight: node.height });
        }
        continue;
      }
      if (state.nodeHeight !== node.height || state.measuredHeight !== height) {
        seen.set(node.id, { ...state, nodeHeight: node.height, measuredHeight: height });
      }
    }
    for (const id of [...seen.keys()]) {
      if (!present.has(id)) seen.delete(id);
    }
    for (const id of [...materialRef.current]) {
      if (!present.has(id)) materialRef.current.delete(id);
    }
    for (const id of [...sentAnswerHeights.keys()]) {
      if (!present.has(id)) sentAnswerHeights.delete(id);
    }
    for (const id of [...conceptStates.keys()]) {
      if (!present.has(id)) conceptStates.delete(id);
    }
    for (const id of [...foldSentHeights.keys()]) {
      if (!present.has(id)) foldSentHeights.delete(id);
    }
    if (heightChanges.size > 0) {
      const moves = pushMovesForHeightChanges(doc.nodes, heightChanges);
      for (const [id, y] of moves) {
        const existing = patches.get(id);
        patches.set(id, { ...(existing ?? { id }), y });
      }
    }
    if (patches.size === 0) return;
    apply({ setNodes: [...patches.values()], quiet: true });
  }, [doc, sizes, apply, far]);
}
