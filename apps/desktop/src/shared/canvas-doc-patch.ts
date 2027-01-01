import {
  CANVAS_EDGE_LIMIT,
  CANVAS_NODE_LIMIT,
  CANVAS_TEXT_LIMIT,
  CANVAS_TITLE_LIMIT,
  cloneValue,
  emptyRest,
  sameValue,
  type CanvasDoc,
  type CanvasLessonEntry,
  type CanvasPatch,
} from "./canvas-doc-types.js";
import {
  applyEdgeSet,
  applyNodeSet,
  deleteEdgeFields,
  editEdges,
  editNodeFields,
  editNodes,
  editOrder,
  editXuegen,
  nodeIdExists,
  pairKey,
  raiseNodes,
  type Work,
} from "./canvas-doc-patch-fields.js";
export { reuseNodes } from "./canvas-doc-reuse.js";


export function applyCanvasPatch(
  doc: CanvasDoc,
  patch: CanvasPatch,
  now: string,
): { ok: true; doc: CanvasDoc; changed: boolean; real: boolean } | { ok: false; reason: string } {
  const rest = doc.rest ?? emptyRest();
  const w: Work = {
    nodes: doc.nodes,
    nodesCopied: false,
    edges: doc.edges,
    edgesCopied: false,
    xuegen: doc.xuegen,
    xuegenCopied: false,
    rest,
    restCopied: doc.rest === undefined || rest.rawEdges === undefined,
    order: rest.order,
    orderCopied: false,
    nodeFields: rest.nodeFields,
    nodeFieldsCopied: false,
    edgeFields: rest.edgeFields,
    edgeFieldsCopied: false,
    rawEdges: rest.rawEdges ?? [],
    changed: false,
    realChange: false,
  };
  for (const candidate of patch.addNodes ?? []) {
    if (nodeIdExists(w, candidate.id)) continue;
    const added = cloneValue(candidate);
    editNodes(w).push(added);
    if (w.order.length > 0) editOrder(w).push({ kind: "node", id: added.id });
    w.changed = true;
    w.realChange = true;
  }
  for (const fields of patch.setNodes ?? []) {
    if (applyNodeSet(w, fields)) w.realChange = true;
  }
  const removedNodes = new Set<string>();
  for (const id of patch.removeNodes ?? []) {
    const index = w.nodes.findIndex((node) => node.id === id);
    if (index === -1) {
      const rawIndex = w.order.findIndex((entry) => entry.kind === "raw" && entry.raw.id === id);
      if (rawIndex !== -1) {
        editOrder(w).splice(rawIndex, 1);
        removedNodes.add(id);
        w.changed = true;
        w.realChange = true;
      }
      continue;
    }
    editNodes(w).splice(index, 1);
    if (Object.hasOwn(w.nodeFields, id)) delete editNodeFields(w)[id];
    if (w.order.some((entry) => entry.kind === "node" && entry.id === id)) {
      w.order = w.order.filter((entry) => !(entry.kind === "node" && entry.id === id));
      w.orderCopied = true;
    }
    removedNodes.add(id);
    w.changed = true;
    w.realChange = true;
  }
  if (patch.raiseNodes !== undefined) raiseNodes(w, patch.raiseNodes);
  if (removedNodes.size > 0) {
    const before = w.edges.length;
    const kept = w.edges.filter((edge) => {
      const drop = removedNodes.has(edge.fromNode) || removedNodes.has(edge.toNode);
      if (drop) deleteEdgeFields(w, edge.id);
      return !drop;
    });
    if (kept.length !== before) {
      w.edges = kept;
      w.edgesCopied = true;
      w.changed = true;
      w.realChange = true;
    }
  }
  const nodeIds = new Set(w.nodes.map((node) => node.id));
  for (const entry of w.order) {
    if (entry.kind === "raw" && typeof entry.raw.id === "string") nodeIds.add(entry.raw.id);
  }
  for (const candidate of patch.addEdges ?? []) {
    if (w.edges.some((edge) => edge.id === candidate.id)) continue;
    if (!nodeIds.has(candidate.fromNode) || !nodeIds.has(candidate.toNode)) continue;
    if (candidate.fromNode === candidate.toNode) continue;
    const key = pairKey(candidate.fromNode, candidate.toNode);
    const duplicate = w.edges.some(
      (edge) => edge.xuegen.by === candidate.xuegen.by && pairKey(edge.fromNode, edge.toNode) === key,
    );
    if (duplicate) continue;
    editEdges(w).push(cloneValue(candidate));
    w.changed = true;
    w.realChange = true;
  }
  for (const fields of patch.setEdges ?? []) {
    if (applyEdgeSet(w, fields)) w.realChange = true;
  }
  for (const id of patch.removeEdges ?? []) {
    const index = w.edges.findIndex((edge) => edge.id === id);
    if (index === -1) continue;
    editEdges(w).splice(index, 1);
    deleteEdgeFields(w, id);
    w.changed = true;
    w.realChange = true;
  }
  if (patch.title !== undefined && patch.title !== w.xuegen.title) {
    editXuegen(w).title = patch.title;
    w.changed = true;
  }
  if (patch.subject !== undefined && patch.subject !== w.xuegen.subject) {
    editXuegen(w).subject = patch.subject;
    w.changed = true;
  }
  if (patch.placed !== undefined) {
    const current = Array.isArray(w.xuegen.placed) ? w.xuegen.placed : [];
    const merged = [...current];
    for (const path of patch.placed) {
      if (!merged.includes(path)) merged.push(path);
    }
    if (!Array.isArray(w.xuegen.placed) || !sameValue(current, merged)) {
      editXuegen(w).placed = merged;
      w.changed = true;
      w.realChange = true;
    }
  }
  if (patch.plugins !== undefined) {
    const current = w.xuegen.plugins;
    const merged: Record<string, boolean> = { ...(current ?? {}) };
    for (const [key, value] of Object.entries(patch.plugins)) {
      if (value === null) delete merged[key];
      else merged[key] = value;
    }
    const next =
      Object.keys(merged).length > 0
        ? merged
        : current !== undefined && Object.keys(current).length === 0
          ? current
          : undefined;
    if (!sameValue(current, next)) {
      if (next === undefined) delete editXuegen(w).plugins;
      else editXuegen(w).plugins = next;
      w.changed = true;
    }
  }
  if (patch.type !== undefined) {
    if (patch.type === null) {
      if (w.xuegen.type !== undefined) {
        delete editXuegen(w).type;
        w.changed = true;
      }
    } else if (w.xuegen.type !== patch.type) {
      editXuegen(w).type = patch.type;
      w.changed = true;
    }
  }
  if (patch.home === true && w.xuegen.home !== true) {
    editXuegen(w).home = true;
    w.changed = true;
  }
  if (patch.lessons !== undefined) {
    const current = w.xuegen.lessons;
    const merged: Record<string, CanvasLessonEntry> = { ...(current ?? {}) };
    let touched = false;
    for (const [key, value] of Object.entries(patch.lessons)) {
      if (value === null) {
        if (Object.hasOwn(merged, key)) {
          delete merged[key];
          touched = true;
        }
      } else if (!sameValue(merged[key], value)) {
        merged[key] = value;
        touched = true;
      }
    }
    const next = Object.keys(merged).length > 0 ? merged : undefined;
    if (touched || !sameValue(current, next)) {
      if (next === undefined) delete editXuegen(w).lessons;
      else editXuegen(w).lessons = next;
      w.changed = true;
      w.realChange = true;
    }
  }
  if (patch.learning !== undefined) {
    if (patch.learning === null) {
      if (w.xuegen.learning !== undefined) {
        delete editXuegen(w).learning;
        w.changed = true;
        w.realChange = true;
      }
    } else if (w.xuegen.learning !== patch.learning) {
      const lessons = w.xuegen.lessons;
      if (lessons !== undefined && Object.hasOwn(lessons, patch.learning)) {
        editXuegen(w).learning = patch.learning;
        w.changed = true;
        w.realChange = true;
      } else if (w.xuegen.learning !== undefined) {
        delete editXuegen(w).learning;
        w.changed = true;
        w.realChange = true;
      }
    }
  }
  if (patch.free !== undefined) {
    if (patch.free === null) {
      if (w.xuegen.free !== undefined) {
        delete editXuegen(w).free;
        w.changed = true;
        w.realChange = true;
      }
    } else if (!sameValue(w.xuegen.free, patch.free)) {
      editXuegen(w).free = cloneValue(patch.free);
      w.changed = true;
      w.realChange = true;
    }
  }
  if (w.xuegen.learning !== undefined) {
    const lessons = w.xuegen.lessons;
    if (lessons === undefined || !Object.hasOwn(lessons, w.xuegen.learning)) {
      delete editXuegen(w).learning;
      w.changed = true;
      w.realChange = true;
    }
  }
  const rawCount = w.order.filter((entry) => entry.kind === "raw").length;
  if (w.nodes.length + rawCount > CANVAS_NODE_LIMIT) {
    return { ok: false, reason: `画布节点超过上限 ${CANVAS_NODE_LIMIT} 个。` };
  }
  if (w.edges.length > CANVAS_EDGE_LIMIT) {
    return { ok: false, reason: `画布边超过上限 ${CANVAS_EDGE_LIMIT} 条。` };
  }
  for (const node of w.nodes) {
    if (typeof node.text === "string" && node.text.length > CANVAS_TEXT_LIMIT) {
      return { ok: false, reason: `节点 ${node.id} 的文字超过上限 ${CANVAS_TEXT_LIMIT} 字。` };
    }
  }
  if (w.xuegen.title.length > CANVAS_TITLE_LIMIT) {
    return { ok: false, reason: `画布标题超过上限 ${CANVAS_TITLE_LIMIT} 字。` };
  }
  if (!w.changed) return { ok: true, doc, changed: false, real: false };
  const restChanged =
    w.restCopied || w.orderCopied || w.nodeFieldsCopied || w.edgeFieldsCopied;
  const nextRest = restChanged
    ? {
        top: rest.top,
        xuegen: rest.xuegen,
        nodeFields: w.nodeFields,
        edgeFields: w.edgeFields,
        rawEdges: w.rawEdges,
        order: w.order,
      }
    : rest;
  const real = w.realChange && patch.quiet !== true;
  const nextXuegen = { ...w.xuegen, updated: now };
  if (real) nextXuegen.worked = now;
  else if (w.xuegen.worked === undefined) nextXuegen.worked = w.xuegen.updated;
  return {
    ok: true,
    doc: {
      nodes: w.nodes,
      edges: w.edges,
      xuegen: nextXuegen,
      rest: nextRest,
    },
    changed: true,
    real,
  };
}
