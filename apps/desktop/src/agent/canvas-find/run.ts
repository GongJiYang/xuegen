import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import type { CanvasFindReply, CanvasFindRequest } from "../../shared/canvas-find.js";
import { cleanFindItems } from "../../shared/canvas-find.js";
import { nodeTitle } from "../canvas/linked.js";
import type { CanvasFindDeps } from "./deps.js";
import type { FindInput } from "./provider.js";

function failReply(
  request: CanvasFindRequest,
  code: "no-key" | "not-ready" | "failed",
  error: string,
): CanvasFindReply {
  return { type: "canvas-find-reply", requestId: request.requestId, ok: false, code, error };
}

function fileOf(node: CanvasDocNode): string | undefined {
  if (typeof node.file === "string" && node.file.trim() !== "") return node.file.trim();
  const file = node.xuegen.file;
  if (typeof file === "string" && file.trim() !== "") return file.trim();
  return undefined;
}

function onCanvasOf(doc: CanvasDoc): FindInput["onCanvas"] {
  return doc.nodes.map((node) => {
    const file = fileOf(node);
    const url =
      typeof node.url === "string" && node.url.trim() !== "" ? node.url.trim() : undefined;
    return {
      nodeId: node.id,
      title: nodeTitle(node),
      ...(url === undefined ? {} : { url }),
      ...(file === undefined ? {} : { file }),
    };
  });
}

function findInputOf(request: CanvasFindRequest, doc: CanvasDoc, node: CanvasDocNode | null): FindInput {
  return {
    title: node === null ? "" : nodeTitle(node),
    body: node === null ? "" : (node.text ?? ""),
    text: request.text.trim(),
    prefer: request.prefer,
    exclude: request.exclude,
    onCanvas: onCanvasOf(doc),
  };
}

function redact(message: string, deps: CanvasFindDeps): string {
  if (deps.exaKey === undefined || deps.exaKey === "") return message;
  return message.replaceAll(deps.exaKey, "***");
}

export async function runCanvasFind(
  request: CanvasFindRequest,
  deps: CanvasFindDeps,
): Promise<CanvasFindReply> {
  let doc: CanvasDoc;
  try {
    doc = deps.readDoc(request.canvasId);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return failReply(request, "failed", redact(message, deps));
  }
  const node =
    request.nodeId === null
      ? null
      : (doc.nodes.find((item) => item.id === request.nodeId) ?? null);
  if (request.nodeId !== null && node === null) return failReply(request, "failed", "找不到这张卡");
  if (deps.provider === null) {
    if (deps.hasExaKey) return failReply(request, "not-ready", "Exa 还没接上，先不能用");
    return failReply(request, "no-key", "还没填 Exa 密钥，画布上的「找资料」还不能用");
  }
  try {
    const output = await deps.provider.find(findInputOf(request, doc, node));
    return {
      type: "canvas-find-reply",
      requestId: request.requestId,
      ok: true,
      direction: output.direction === "paper" ? "paper" : "article",
      note: typeof output.note === "string" ? output.note : "",
      items: cleanFindItems(output.items),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return failReply(request, "failed", redact(`没找到资料：${message}`, deps));
  }
}
