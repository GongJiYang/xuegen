import { useEffect, useMemo, useRef } from "react";
import type { CanvasDoc, CanvasDocNode, CanvasNodePatch } from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { pushMovesForHeightChanges, temporaryCardMoves } from "../../core/canvas/card-push.js";

const HEIGHT_TOLERANCE = 8;

interface ConceptPush {
  originalY: number;
  pushedY: number;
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
    if (!next.has(node.id)) next.set(node.id, { w: node.width, h: node.height });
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
  const conceptPushesRef = useRef(new Map<string, Map<string, ConceptPush>>());
  const conceptHeightsRef = useRef(new Map<string, number>());

  useEffect(() => {
    if (far) return;
    const patches = new Map<string, CanvasNodePatch>();
    const heightChanges = new Map<string, number>();
    const seen = seenRef.current;
    const sentAnswerHeights = sentAnswerHeightsRef.current;
    const present = new Set<string>();
    for (const node of doc.nodes) {
      if (
        node.xuegen.kind !== "card" &&
        node.xuegen.kind !== "answer" &&
        node.xuegen.kind !== "material" &&
        node.xuegen.kind !== "concept"
      ) {
        continue;
      }
      const size = sizes.get(node.id);
      if (size === undefined) continue;
      present.add(node.id);
      const height = Math.round(size.h);
      if (node.xuegen.kind === "concept") {
        const previousHeight = conceptHeightsRef.current.get(node.id);
        if (previousHeight === height) continue;
        conceptHeightsRef.current.set(node.id, height);
        if (Math.abs(height - node.height) < HEIGHT_TOLERANCE) continue;
        patches.set(node.id, { ...(patches.get(node.id) ?? { id: node.id }), height });
        if (height > node.height) {
          heightChanges.set(node.id, height);
          continue;
        }
        const delta = node.height - height;
        const tracked = conceptPushesRef.current.get(node.id);
        if (tracked !== undefined) {
          const nextTracked = new Map<string, ConceptPush>();
          for (const [otherId, entry] of tracked) {
            const other = doc.nodes.find((item) => item.id === otherId);
            if (other === undefined) continue;
            if (Math.abs(other.y - entry.pushedY) > 1) continue;
            const nextY = Math.max(entry.originalY, Math.round(other.y - delta));
            if (nextY !== other.y) {
              patches.set(otherId, { ...(patches.get(otherId) ?? { id: otherId }), y: nextY });
            }
            if (nextY > entry.originalY) {
              nextTracked.set(otherId, { originalY: entry.originalY, pushedY: nextY });
            }
          }
          if (nextTracked.size === 0) conceptPushesRef.current.delete(node.id);
          else conceptPushesRef.current.set(node.id, nextTracked);
        }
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
    for (const id of [...conceptHeightsRef.current.keys()]) {
      if (!present.has(id)) conceptHeightsRef.current.delete(id);
    }
    for (const [conceptId, tracked] of [...conceptPushesRef.current]) {
      if (!present.has(conceptId)) {
        conceptPushesRef.current.delete(conceptId);
        continue;
      }
      for (const otherId of [...tracked.keys()]) {
        if (!present.has(otherId)) tracked.delete(otherId);
      }
      if (tracked.size === 0) conceptPushesRef.current.delete(conceptId);
    }
    if (heightChanges.size > 0) {
      const moves = pushMovesForHeightChanges(doc.nodes, heightChanges);
      for (const [id, y] of moves) {
        const existing = patches.get(id);
        patches.set(id, { ...(existing ?? { id }), y });
      }
      for (const conceptId of heightChanges.keys()) {
        if (!doc.nodes.some((node) => node.id === conceptId && node.xuegen.kind === "concept")) {
          continue;
        }
        const height = heightChanges.get(conceptId);
        if (height === undefined) continue;
        const perConcept = pushMovesForHeightChanges(doc.nodes, new Map([[conceptId, height]]));
        const tracked = conceptPushesRef.current.get(conceptId) ?? new Map<string, ConceptPush>();
        for (const otherId of perConcept.keys()) {
          const other = doc.nodes.find((node) => node.id === otherId);
          if (other === undefined) continue;
          const existing = tracked.get(otherId);
          const pushedY = moves.get(otherId) ?? perConcept.get(otherId) ?? other.y;
          tracked.set(otherId, {
            originalY: existing?.originalY ?? other.y,
            pushedY,
          });
        }
        if (tracked.size > 0) conceptPushesRef.current.set(conceptId, tracked);
      }
    }
    if (patches.size === 0) return;
    apply({ setNodes: [...patches.values()] });
  }, [doc, sizes, apply, far]);
}
