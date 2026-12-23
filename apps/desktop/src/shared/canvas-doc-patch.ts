import {
  CANVAS_EDGE_KEYS,
  CANVAS_EDGE_LIMIT,
  CANVAS_NODE_KEYS,
  CANVAS_NODE_LIMIT,
  CANVAS_TEXT_LIMIT,
  CANVAS_TITLE_LIMIT,
  cloneValue,
  emptyRest,
  isRecord,
  sameValue,
  type CanvasDoc,
  type CanvasEdgePatch,
  type CanvasEdgeXuegen,
  type CanvasNodePatch,
  type CanvasNodeXuegen,
  type CanvasOrderEntry,
  type CanvasPatch,
} from "./canvas-doc-types.js";

function nodeIdExists(doc: CanvasDoc, id: string): boolean {
  if (doc.nodes.some((node) => node.id === id)) return true;
  return doc.rest.order.some((entry) => entry.kind === "raw" && entry.raw.id === id);
}

function deleteExtraField(
  fields: Record<string, Record<string, unknown>>,
  id: string,
  key: string,
): boolean {
  const extras = fields[id];
  if (extras === undefined || !Object.hasOwn(extras, key)) return false;
  delete extras[key];
  if (Object.keys(extras).length === 0) delete fields[id];
  return true;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

function applyNodeSet(doc: CanvasDoc, fields: CanvasNodePatch): boolean {
  const node = doc.nodes.find((item) => item.id === fields.id);
  if (node === undefined) return false;
  let changed = false;
  for (const [key, value] of Object.entries(fields)) {
    if (key === "id" || value === undefined) continue;
    if (key === "xuegen") {
      if (!isRecord(value)) continue;
      const nextXuegen = { ...node.xuegen, ...value } as CanvasNodeXuegen;
      if (!sameValue(node.xuegen, nextXuegen)) {
        node.xuegen = nextXuegen;
        changed = true;
      }
      continue;
    }
    if (CANVAS_NODE_KEYS.includes(key)) {
      const record = node as unknown as Record<string, unknown>;
      if (key === "color") {
        if (value === null) {
          if (key in record) {
            delete record[key];
            changed = true;
          }
          if (deleteExtraField(doc.rest.nodeFields, node.id, key)) changed = true;
          continue;
        }
        if (!sameValue(record[key], value)) {
          record[key] = value;
          changed = true;
        }
        if (deleteExtraField(doc.rest.nodeFields, node.id, key)) changed = true;
        continue;
      }
      if (value === null && (key === "text" || key === "file" || key === "url")) {
        if (key in record) {
          delete record[key];
          changed = true;
        }
        continue;
      }
      if (!sameValue(record[key], value)) {
        record[key] = value;
        changed = true;
      }
      continue;
    }
    const extras = doc.rest.nodeFields[node.id] ?? {};
    if (!sameValue(extras[key], value)) {
      extras[key] = value;
      doc.rest.nodeFields[node.id] = extras;
      changed = true;
    }
  }
  return changed;
}

function applyEdgeSet(doc: CanvasDoc, fields: CanvasEdgePatch): boolean {
  const edge = doc.edges.find((item) => item.id === fields.id);
  if (edge === undefined) return false;
  let changed = false;
  for (const [key, value] of Object.entries(fields)) {
    if (key === "id" || value === undefined) continue;
    if (key === "xuegen") {
      if (!isRecord(value)) continue;
      const nextXuegen = { ...edge.xuegen, ...value } as CanvasEdgeXuegen;
      if (!sameValue(edge.xuegen, nextXuegen)) {
        edge.xuegen = nextXuegen;
        changed = true;
      }
      continue;
    }
    if (CANVAS_EDGE_KEYS.includes(key)) {
      const record = edge as unknown as Record<string, unknown>;
      if (key === "color") {
        if (value === null) {
          if (key in record) {
            delete record[key];
            changed = true;
          }
          if (deleteExtraField(doc.rest.edgeFields, edge.id, key)) changed = true;
          continue;
        }
        if (!sameValue(record[key], value)) {
          record[key] = value;
          changed = true;
        }
        if (deleteExtraField(doc.rest.edgeFields, edge.id, key)) changed = true;
        continue;
      }
      if (value === null && key === "label") {
        if (key in record) {
          delete record[key];
          changed = true;
        }
        continue;
      }
      if (!sameValue(record[key], value)) {
        record[key] = value;
        changed = true;
      }
      continue;
    }
    const extras = doc.rest.edgeFields[edge.id] ?? {};
    if (!sameValue(extras[key], value)) {
      extras[key] = value;
      doc.rest.edgeFields[edge.id] = extras;
      changed = true;
    }
  }
  return changed;
}


function sameOrder(left: readonly CanvasOrderEntry[], right: readonly CanvasOrderEntry[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((entry, index) => {
    const other = right[index];
    if (other === undefined || entry.kind !== other.kind) return false;
    if (entry.kind === "raw" || other.kind === "raw") {
      return entry.kind === "raw" && other.kind === "raw" && entry.raw === other.raw;
    }
    return entry.id === other.id;
  });
}

function raiseNodes(doc: CanvasDoc, ids: readonly string[]): boolean {
  const existing = new Set(doc.nodes.map((node) => node.id));
  const wanted: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (!existing.has(id) || seen.has(id)) continue;
    seen.add(id);
    wanted.push(id);
  }
  if (wanted.length === 0) return false;
  const useOrder = doc.rest.order.length > 0;
  const current: CanvasOrderEntry[] = useOrder
    ? [...doc.rest.order]
    : doc.nodes.map((node) => ({ kind: "node", id: node.id }));
  const listed = new Set(current.flatMap((entry) => (entry.kind === "node" ? [entry.id] : [])));
  for (const node of doc.nodes) {
    if (!listed.has(node.id)) current.push({ kind: "node", id: node.id });
  }
  const wantedSet = new Set(wanted);
  const kept = current.filter((entry) => entry.kind === "raw" || !wantedSet.has(entry.id));
  const next: CanvasOrderEntry[] = [
    ...kept,
    ...wanted.map((id) => ({ kind: "node" as const, id })),
  ];
  if (sameOrder(current, next)) return false;
  if (useOrder) {
    doc.rest.order = next;
  }
  const rank = new Map<string, number>();
  let index = 0;
  for (const entry of next) {
    if (entry.kind !== "node") continue;
    rank.set(entry.id, index);
    index += 1;
  }
  doc.nodes.sort((left, right) => (rank.get(left.id) ?? index) - (rank.get(right.id) ?? index));
  return true;
}

export function applyCanvasPatch(
  doc: CanvasDoc,
  patch: CanvasPatch,
  now: string,
): { ok: true; doc: CanvasDoc; changed: boolean } | { ok: false; reason: string } {
  const next = cloneValue(doc);
  if (next.rest === undefined) next.rest = emptyRest();
  if (next.rest.rawEdges === undefined) next.rest.rawEdges = [];
  let changed = false;
  for (const candidate of patch.addNodes ?? []) {
    if (nodeIdExists(next, candidate.id)) continue;
    const added = cloneValue(candidate);
    next.nodes.push(added);
    if (next.rest.order.length > 0) next.rest.order.push({ kind: "node", id: added.id });
    changed = true;
  }
  for (const fields of patch.setNodes ?? []) {
    if (applyNodeSet(next, fields)) changed = true;
  }
  const removedNodes = new Set<string>();
  for (const id of patch.removeNodes ?? []) {
    const index = next.nodes.findIndex((node) => node.id === id);
    if (index === -1) {
      const rawIndex = next.rest.order.findIndex((entry) => entry.kind === "raw" && entry.raw.id === id);
      if (rawIndex !== -1) {
        next.rest.order.splice(rawIndex, 1);
        removedNodes.add(id);
        changed = true;
      }
      continue;
    }
    next.nodes.splice(index, 1);
    delete next.rest.nodeFields[id];
    next.rest.order = next.rest.order.filter((entry) => !(entry.kind === "node" && entry.id === id));
    removedNodes.add(id);
    changed = true;
  }
  if (patch.raiseNodes !== undefined && raiseNodes(next, patch.raiseNodes)) changed = true;
  if (removedNodes.size > 0) {
    const before = next.edges.length;
    next.edges = next.edges.filter((edge) => {
      const drop = removedNodes.has(edge.fromNode) || removedNodes.has(edge.toNode);
      if (drop) delete next.rest.edgeFields[edge.id];
      return !drop;
    });
    if (next.edges.length !== before) changed = true;
  }
  const nodeIds = new Set(next.nodes.map((node) => node.id));
  for (const entry of next.rest.order) {
    if (entry.kind === "raw" && typeof entry.raw.id === "string") nodeIds.add(entry.raw.id);
  }
  for (const candidate of patch.addEdges ?? []) {
    if (next.edges.some((edge) => edge.id === candidate.id)) continue;
    if (!nodeIds.has(candidate.fromNode) || !nodeIds.has(candidate.toNode)) continue;
    if (candidate.fromNode === candidate.toNode) continue;
    const key = pairKey(candidate.fromNode, candidate.toNode);
    const duplicate = next.edges.some(
      (edge) => edge.xuegen.by === candidate.xuegen.by && pairKey(edge.fromNode, edge.toNode) === key,
    );
    if (duplicate) continue;
    next.edges.push(cloneValue(candidate));
    changed = true;
  }
  for (const fields of patch.setEdges ?? []) {
    if (applyEdgeSet(next, fields)) changed = true;
  }
  for (const id of patch.removeEdges ?? []) {
    const index = next.edges.findIndex((edge) => edge.id === id);
    if (index === -1) continue;
    next.edges.splice(index, 1);
    delete next.rest.edgeFields[id];
    changed = true;
  }
  if (patch.title !== undefined && patch.title !== next.xuegen.title) {
    next.xuegen.title = patch.title;
    changed = true;
  }
  if (patch.subject !== undefined && patch.subject !== next.xuegen.subject) {
    next.xuegen.subject = patch.subject;
    changed = true;
  }
  const rawCount = next.rest.order.filter((entry) => entry.kind === "raw").length;
  if (next.nodes.length + rawCount > CANVAS_NODE_LIMIT) {
    return { ok: false, reason: `画布节点超过上限 ${CANVAS_NODE_LIMIT} 个。` };
  }
  if (next.edges.length > CANVAS_EDGE_LIMIT) {
    return { ok: false, reason: `画布边超过上限 ${CANVAS_EDGE_LIMIT} 条。` };
  }
  for (const node of next.nodes) {
    if (typeof node.text === "string" && node.text.length > CANVAS_TEXT_LIMIT) {
      return { ok: false, reason: `节点 ${node.id} 的文字超过上限 ${CANVAS_TEXT_LIMIT} 字。` };
    }
  }
  if (next.xuegen.title.length > CANVAS_TITLE_LIMIT) {
    return { ok: false, reason: `画布标题超过上限 ${CANVAS_TITLE_LIMIT} 字。` };
  }
  if (!changed) return { ok: true, doc, changed: false };
  next.xuegen.updated = now;
  return { ok: true, doc: next, changed: true };
}
