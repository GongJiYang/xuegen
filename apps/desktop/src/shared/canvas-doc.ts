import type { CanvasColor } from "./lesson-canvas.js";
import {
  CANVAS_EDGE_BYS,
  CANVAS_EDGE_KEYS,
  CANVAS_NODE_KEYS,
  CANVAS_NODE_KINDS,
  CANVAS_NODE_TYPES,
  CANVAS_TOP_KEYS,
  CANVAS_XUEGEN_KEYS,
  emptyRest,
  isCanvasColor,
  isFiniteNumber,
  isNonEmptyString,
  isRecord,
  orderedXuegen,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
  type CanvasDocRest,
  type CanvasDocXuegen,
  type CanvasEdgeBy,
  type CanvasEdgeXuegen,
  type CanvasNodeKind,
  type CanvasNodeType,
  type CanvasNodeXuegen,
} from "./canvas-doc-types.js";

export type {
  CanvasDoc,
  CanvasDocEdge,
  CanvasDocNode,
  CanvasDocRest,
  CanvasDocXuegen,
  CanvasEdgeBy,
  CanvasEdgePatch,
  CanvasEdgeXuegen,
  CanvasListItem,
  CanvasNodeKind,
  CanvasNodePatch,
  CanvasNodeType,
  CanvasNodeXuegen,
  CanvasOrderEntry,
  CanvasPatch,
  CanvasRequest,
  CanvasResults,
  CanvasTrashEntry,
} from "./canvas-doc-types.js";
export {
  CANVAS_EDGE_LIMIT,
  CANVAS_NODE_LIMIT,
  CANVAS_PATCH_KEYS,
  CANVAS_TEXT_LIMIT,
  CANVAS_TITLE_LIMIT,
} from "./canvas-doc-types.js";
export { applyCanvasPatch } from "./canvas-doc-patch.js";
export { reuseNodes } from "./canvas-doc-reuse.js";
export { emptyRest } from "./canvas-doc-types.js";

export function emptyCanvasDoc(input: { title: string; subject: string | null; now: string }): CanvasDoc {
  return {
    nodes: [],
    edges: [],
    xuegen: {
      version: 1,
      title: input.title,
      subject: input.subject,
      created: input.now,
      updated: input.now,
    },
    rest: emptyRest(),
  };
}

export function parseCanvasDoc(text: string): { ok: true; doc: CanvasDoc } | { ok: false; reason: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "画布不是合法 JSON。" };
  }
  if (!isRecord(raw) || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) {
    return { ok: false, reason: "画布缺少 nodes 或 edges 数组。" };
  }
  const rest = emptyRest();
  for (const [key, value] of Object.entries(raw)) {
    if (!CANVAS_TOP_KEYS.includes(key)) rest.top[key] = value;
  }
  const rawXuegen = isRecord(raw.xuegen) ? raw.xuegen : {};
  const xuegen: CanvasDocXuegen = {
    version: 1,
    title: typeof rawXuegen.title === "string" ? rawXuegen.title : "",
    subject: typeof rawXuegen.subject === "string" ? rawXuegen.subject : null,
    created: typeof rawXuegen.created === "string" ? rawXuegen.created : "",
    updated: typeof rawXuegen.updated === "string" ? rawXuegen.updated : "",
  };
  if (
    Array.isArray(rawXuegen.placed) &&
    rawXuegen.placed.every((item) => typeof item === "string" && item.length > 0)
  ) {
    xuegen.placed = rawXuegen.placed as string[];
  }
  if (
    isRecord(rawXuegen.plugins) &&
    Object.values(rawXuegen.plugins).every((item) => typeof item === "boolean")
  ) {
    xuegen.plugins = rawXuegen.plugins as Record<string, boolean>;
  }
  if (rawXuegen.home === true) xuegen.home = true;
  for (const [key, value] of Object.entries(rawXuegen)) {
    if (!CANVAS_XUEGEN_KEYS.includes(key)) rest.xuegen[key] = value;
    else if (key === "placed" && xuegen.placed === undefined) rest.xuegen[key] = value;
    else if (key === "plugins" && xuegen.plugins === undefined) rest.xuegen[key] = value;
    else if (key === "home" && xuegen.home === undefined) rest.xuegen[key] = value;
  }
  const nodes: CanvasDocNode[] = [];
  for (const item of raw.nodes) {
    if (!isRecord(item)) continue;
    if (
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.type) ||
      !isFiniteNumber(item.x) ||
      !isFiniteNumber(item.y) ||
      !isFiniteNumber(item.width) ||
      !isFiniteNumber(item.height)
    ) {
      rest.order.push({ kind: "raw", raw: item });
      continue;
    }
    if (!CANVAS_NODE_TYPES.includes(item.type)) {
      rest.order.push({ kind: "raw", raw: item });
      continue;
    }
    const rawNodeXuegen = isRecord(item.xuegen) ? item.xuegen : {};
    const kind = typeof rawNodeXuegen.kind === "string" && CANVAS_NODE_KINDS.includes(rawNodeXuegen.kind)
      ? rawNodeXuegen.kind as CanvasNodeKind
      : item.type === "file" ? "material" : "note";
    const nodeXuegen: CanvasNodeXuegen = { kind };
    for (const [key, value] of Object.entries(rawNodeXuegen)) {
      if (key !== "kind") nodeXuegen[key] = value;
    }
    const node: CanvasDocNode = {
      id: item.id,
      type: item.type as CanvasNodeType,
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
      xuegen: nodeXuegen,
    };
    if (isCanvasColor(item.color)) node.color = item.color;
    if (typeof item.text === "string") node.text = item.text;
    if (typeof item.file === "string") node.file = item.file;
    if (typeof item.url === "string") node.url = item.url;
    const extras: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(item)) {
      if (!CANVAS_NODE_KEYS.includes(key)) extras[key] = value;
      else if (key === "color" && !isCanvasColor(value)) extras[key] = value;
    }
    if (Object.keys(extras).length > 0) rest.nodeFields[node.id] = extras;
    nodes.push(node);
    rest.order.push({ kind: "node", id: node.id });
  }
  const edges: CanvasDocEdge[] = [];
  for (const item of raw.edges) {
    if (!isRecord(item)) continue;
    if (!isNonEmptyString(item.id) || !isNonEmptyString(item.fromNode) || !isNonEmptyString(item.toNode)) {
      rest.rawEdges.push(item);
      continue;
    }
    const rawEdgeXuegen = isRecord(item.xuegen) ? item.xuegen : {};
    const by = typeof rawEdgeXuegen.by === "string" && CANVAS_EDGE_BYS.includes(rawEdgeXuegen.by)
      ? rawEdgeXuegen.by as CanvasEdgeBy
      : "user";
    const edgeXuegen: CanvasEdgeXuegen = { by };
    if (typeof rawEdgeXuegen.why === "string") edgeXuegen.why = rawEdgeXuegen.why;
    for (const [key, value] of Object.entries(rawEdgeXuegen)) {
      if (key !== "by" && key !== "why") edgeXuegen[key] = value;
    }
    const edge: CanvasDocEdge = {
      id: item.id,
      fromNode: item.fromNode,
      toNode: item.toNode,
      xuegen: edgeXuegen,
    };
    if (typeof item.label === "string") edge.label = item.label;
    if (isCanvasColor(item.color)) edge.color = item.color;
    const extras: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(item)) {
      if (!CANVAS_EDGE_KEYS.includes(key)) extras[key] = value;
      else if (key === "color" && !isCanvasColor(value)) extras[key] = value;
    }
    if (Object.keys(extras).length > 0) rest.edgeFields[edge.id] = extras;
    edges.push(edge);
  }
  if (!rest.order.some((entry) => entry.kind === "raw")) rest.order = [];
  return { ok: true, doc: { nodes, edges, xuegen, rest } };
}

function serializeNode(node: CanvasDocNode, extras: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: node.id,
    type: node.type,
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
  };
  if (node.color !== undefined) out.color = node.color;
  if (node.text !== undefined) out.text = node.text;
  if (node.file !== undefined) out.file = node.file;
  if (node.url !== undefined) out.url = node.url;
  out.xuegen = orderedXuegen(node.xuegen, ["kind"]);
  if (extras !== undefined) {
    for (const [key, value] of Object.entries(extras)) {
      if (!(key in out)) out[key] = value;
    }
  }
  return out;
}

function serializeEdge(edge: CanvasDocEdge, extras: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: edge.id,
    fromNode: edge.fromNode,
    toNode: edge.toNode,
  };
  if (edge.label !== undefined) out.label = edge.label;
  if (edge.color !== undefined) out.color = edge.color;
  out.xuegen = orderedXuegen(edge.xuegen, ["by", "why"]);
  if (extras !== undefined) {
    for (const [key, value] of Object.entries(extras)) {
      if (!(key in out)) out[key] = value;
    }
  }
  return out;
}

export function serializeCanvasDoc(doc: CanvasDoc): string {
  const rest: CanvasDocRest = doc.rest ?? emptyRest();
  const byId = new Map(doc.nodes.map((node) => [node.id, node]));
  const seen = new Set<string>();
  const nodes: Record<string, unknown>[] = [];
  for (const entry of rest.order ?? []) {
    if (entry.kind === "raw") {
      nodes.push(entry.raw);
      continue;
    }
    const node = byId.get(entry.id);
    if (node === undefined || seen.has(node.id)) continue;
    seen.add(node.id);
    nodes.push(serializeNode(node, rest.nodeFields[node.id]));
  }
  for (const node of doc.nodes) {
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    nodes.push(serializeNode(node, rest.nodeFields[node.id]));
  }
  const edges = doc.edges.map((edge) => serializeEdge(edge, rest.edgeFields[edge.id]));
  for (const raw of rest.rawEdges ?? []) edges.push(raw);
  const xuegen: Record<string, unknown> = {
    version: 1,
    title: doc.xuegen.title,
    subject: doc.xuegen.subject,
    created: doc.xuegen.created,
    updated: doc.xuegen.updated,
  };
  if (doc.xuegen.placed !== undefined) xuegen.placed = doc.xuegen.placed;
  if (doc.xuegen.plugins !== undefined && Object.keys(doc.xuegen.plugins).length > 0) {
    xuegen.plugins = doc.xuegen.plugins;
  }
  if (doc.xuegen.home === true) xuegen.home = true;
  for (const [key, value] of Object.entries(rest.xuegen ?? {})) {
    if (!(key in xuegen)) xuegen[key] = value;
  }
  const out: Record<string, unknown> = { nodes, edges, xuegen };
  for (const [key, value] of Object.entries(rest.top ?? {})) {
    if (!(key in out)) out[key] = value;
  }
  return `${JSON.stringify(out, null, 2)}\n`;
}

export function canvasIdFor(date: string, existing: string[]): string {
  const used = new Set(existing);
  for (let index = 1; ; index += 1) {
    const id = `${date}-${String(index).padStart(2, "0")}`;
    if (!used.has(id)) return id;
  }
}

export function isCanvasId(id: string): boolean {
  if (id === "" || id.includes("/") || id.includes("..")) return false;
  return /^\d{4}-\d{2}-\d{2}-\d{2,3}$/.test(id) || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id);
}

export type { CanvasColor };
