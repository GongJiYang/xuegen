import {
  CANVAS_EDGE_KEYS,
  CANVAS_NODE_KEYS,
  isRecord,
  sameValue,
  type CanvasDocEdge,
  type CanvasDocNode,
  type CanvasDocRest,
  type CanvasDocXuegen,
  type CanvasEdgePatch,
  type CanvasEdgeXuegen,
  type CanvasNodePatch,
  type CanvasNodeXuegen,
  type CanvasOrderEntry,
} from "./canvas-doc-types.js";

export interface Work {
  nodes: CanvasDocNode[];
  nodesCopied: boolean;
  edges: CanvasDocEdge[];
  edgesCopied: boolean;
  xuegen: CanvasDocXuegen;
  xuegenCopied: boolean;
  rest: CanvasDocRest;
  restCopied: boolean;
  order: CanvasOrderEntry[];
  orderCopied: boolean;
  nodeFields: Record<string, Record<string, unknown>>;
  nodeFieldsCopied: boolean;
  edgeFields: Record<string, Record<string, unknown>>;
  edgeFieldsCopied: boolean;
  rawEdges: Record<string, unknown>[];
  changed: boolean;
  realChange: boolean;
}

export function editNodes(w: Work): CanvasDocNode[] {
  if (!w.nodesCopied) {
    w.nodes = [...w.nodes];
    w.nodesCopied = true;
  }
  return w.nodes;
}

export function editEdges(w: Work): CanvasDocEdge[] {
  if (!w.edgesCopied) {
    w.edges = [...w.edges];
    w.edgesCopied = true;
  }
  return w.edges;
}

export function editXuegen(w: Work): CanvasDocXuegen {
  if (!w.xuegenCopied) {
    w.xuegen = { ...w.xuegen };
    w.xuegenCopied = true;
  }
  return w.xuegen;
}

export function editOrder(w: Work): CanvasOrderEntry[] {
  if (!w.orderCopied) {
    w.order = [...w.order];
    w.orderCopied = true;
  }
  return w.order;
}

export function editNodeFields(w: Work): Record<string, Record<string, unknown>> {
  if (!w.nodeFieldsCopied) {
    w.nodeFields = { ...w.nodeFields };
    w.nodeFieldsCopied = true;
  }
  return w.nodeFields;
}

export function editEdgeFields(w: Work): Record<string, Record<string, unknown>> {
  if (!w.edgeFieldsCopied) {
    w.edgeFields = { ...w.edgeFields };
    w.edgeFieldsCopied = true;
  }
  return w.edgeFields;
}

export function deleteField(
  w: Work,
  mapKind: "node" | "edge",
  id: string,
  key: string,
): boolean {
  const fields = mapKind === "node" ? w.nodeFields : w.edgeFields;
  const extras = fields[id];
  if (extras === undefined || !Object.hasOwn(extras, key)) return false;
  const nextExtras = { ...extras };
  delete nextExtras[key];
  const map = mapKind === "node" ? editNodeFields(w) : editEdgeFields(w);
  if (Object.keys(nextExtras).length === 0) delete map[id];
  else map[id] = nextExtras;
  return true;
}

export function deleteEdgeFields(w: Work, id: string): void {
  if (!Object.hasOwn(w.edgeFields, id)) return;
  delete editEdgeFields(w)[id];
}

export function nodeIdExists(w: Work, id: string): boolean {
  if (w.nodes.some((node) => node.id === id)) return true;
  return w.order.some((entry) => entry.kind === "raw" && entry.raw.id === id);
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

export function applyNodeSet(w: Work, fields: CanvasNodePatch): boolean {
  const index = w.nodes.findIndex((item) => item.id === fields.id);
  const node = w.nodes[index];
  if (node === undefined) return false;
  let next: CanvasDocNode | null = null;
  let changed = false;
  const ensure = (): CanvasDocNode => {
    if (next === null) next = { ...node };
    return next;
  };
  for (const [key, value] of Object.entries(fields)) {
    if (key === "id" || value === undefined) continue;
    if (key === "xuegen") {
      if (!isRecord(value)) continue;
      const current = next ?? node;
      const nextXuegen = { ...current.xuegen } as Record<string, unknown>;
      for (const [xuegenKey, xuegenValue] of Object.entries(value)) {
        if (xuegenValue === null || xuegenValue === undefined) delete nextXuegen[xuegenKey];
        else nextXuegen[xuegenKey] = xuegenValue;
      }
      if (!sameValue(current.xuegen, nextXuegen)) {
        ensure().xuegen = nextXuegen as CanvasNodeXuegen;
        changed = true;
      }
      continue;
    }
    if (CANVAS_NODE_KEYS.includes(key)) {
      const record = (next ?? node) as unknown as Record<string, unknown>;
      if (key === "color") {
        if (value === null) {
          if (key in record) {
            delete (ensure() as unknown as Record<string, unknown>)[key];
            changed = true;
          }
          if (deleteField(w, "node", node.id, key)) changed = true;
          continue;
        }
        if (!sameValue(record[key], value)) {
          (ensure() as unknown as Record<string, unknown>)[key] = value;
          changed = true;
        }
        if (deleteField(w, "node", node.id, key)) changed = true;
        continue;
      }
      if (value === null && (key === "text" || key === "file" || key === "url")) {
        if (key in record) {
          delete (ensure() as unknown as Record<string, unknown>)[key];
          changed = true;
        }
        continue;
      }
      if (!sameValue(record[key], value)) {
        (ensure() as unknown as Record<string, unknown>)[key] = value;
        changed = true;
      }
      continue;
    }
    const extras = w.nodeFields[node.id] ?? {};
    if (!sameValue(extras[key], value)) {
      const map = editNodeFields(w);
      map[node.id] = { ...(map[node.id] ?? {}), [key]: value };
      changed = true;
    }
  }
  if (!changed || next === null) return false;
  editNodes(w)[index] = next;
  w.changed = true;
  return true;
}

export function applyEdgeSet(w: Work, fields: CanvasEdgePatch): boolean {
  const index = w.edges.findIndex((item) => item.id === fields.id);
  const edge = w.edges[index];
  if (edge === undefined) return false;
  let next: CanvasDocEdge | null = null;
  let changed = false;
  const ensure = (): CanvasDocEdge => {
    if (next === null) next = { ...edge };
    return next;
  };
  for (const [key, value] of Object.entries(fields)) {
    if (key === "id" || value === undefined) continue;
    if (key === "xuegen") {
      if (!isRecord(value)) continue;
      const current = next ?? edge;
      const nextXuegen = { ...current.xuegen, ...value } as CanvasEdgeXuegen;
      if (!sameValue(current.xuegen, nextXuegen)) {
        ensure().xuegen = nextXuegen;
        changed = true;
      }
      continue;
    }
    if (CANVAS_EDGE_KEYS.includes(key)) {
      const record = (next ?? edge) as unknown as Record<string, unknown>;
      if (key === "color") {
        if (value === null) {
          if (key in record) {
            delete (ensure() as unknown as Record<string, unknown>)[key];
            changed = true;
          }
          if (deleteField(w, "edge", edge.id, key)) changed = true;
          continue;
        }
        if (!sameValue(record[key], value)) {
          (ensure() as unknown as Record<string, unknown>)[key] = value;
          changed = true;
        }
        if (deleteField(w, "edge", edge.id, key)) changed = true;
        continue;
      }
      if (value === null && key === "label") {
        if (key in record) {
          delete (ensure() as unknown as Record<string, unknown>)[key];
          changed = true;
        }
        continue;
      }
      if (!sameValue(record[key], value)) {
        (ensure() as unknown as Record<string, unknown>)[key] = value;
        changed = true;
      }
      continue;
    }
    const extras = w.edgeFields[edge.id] ?? {};
    if (!sameValue(extras[key], value)) {
      const map = editEdgeFields(w);
      map[edge.id] = { ...(map[edge.id] ?? {}), [key]: value };
      changed = true;
    }
  }
  if (!changed || next === null) return false;
  editEdges(w)[index] = next;
  w.changed = true;
  return true;
}

export function sameOrder(left: readonly CanvasOrderEntry[], right: readonly CanvasOrderEntry[]): boolean {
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

export function raiseNodes(w: Work, ids: readonly string[]): boolean {
  const existing = new Set(w.nodes.map((node) => node.id));
  const wanted: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (!existing.has(id) || seen.has(id)) continue;
    seen.add(id);
    wanted.push(id);
  }
  if (wanted.length === 0) return false;
  const useOrder = w.order.length > 0;
  const current: CanvasOrderEntry[] = useOrder
    ? [...w.order]
    : w.nodes.map((node) => ({ kind: "node", id: node.id }));
  const listed = new Set(current.flatMap((entry) => (entry.kind === "node" ? [entry.id] : [])));
  for (const node of w.nodes) {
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
    w.order = next;
    w.orderCopied = true;
  }
  const rank = new Map<string, number>();
  let index = 0;
  for (const entry of next) {
    if (entry.kind !== "node") continue;
    rank.set(entry.id, index);
    index += 1;
  }
  const sorted = [...w.nodes].sort(
    (left, right) => (rank.get(left.id) ?? index) - (rank.get(right.id) ?? index),
  );
  if (sorted.some((node, position) => node !== w.nodes[position])) {
    w.nodes = sorted;
    w.nodesCopied = true;
  }
  w.changed = true;
  return true;
}
