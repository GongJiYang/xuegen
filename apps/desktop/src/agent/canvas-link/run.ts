import type { CanvasDocEdge } from "../../shared/canvas-doc.js";
import type { CanvasLinkReply, CanvasLinkRequest } from "../../shared/canvas-link.js";
import { AI_LINK_COLOR } from "../../shared/canvas-link.js";
import { learningValue } from "../../shared/learning-flow/settings.js";
import { canvasPluginOn } from "../../shared/plugins.js";
import { completeValidated } from "../canvas/limit.js";
import { uniqueId } from "../canvas/nodes.js";
import { isCardKind } from "../../shared/canvas-concept.js";
import { linkCandidates } from "./candidates.js";
import type { CanvasLinkDeps } from "./deps.js";
import { parseLinkResult } from "./parse.js";
import { linkPrompt } from "./prompt.js";

function failReply(request: CanvasLinkRequest, error: string): CanvasLinkReply {
  return { type: "canvas-link-reply", requestId: request.requestId, ok: false, error };
}

function okReply(request: CanvasLinkRequest, edgeId: string | null): CanvasLinkReply {
  return { type: "canvas-link-reply", requestId: request.requestId, ok: true, edgeId };
}

let tail: Promise<void> = Promise.resolve();

export function runCanvasLink(
  request: CanvasLinkRequest,
  deps: CanvasLinkDeps,
): Promise<CanvasLinkReply> {
  const task = tail.then(() => runOnce(request, deps));
  tail = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

async function runOnce(
  request: CanvasLinkRequest,
  deps: CanvasLinkDeps,
): Promise<CanvasLinkReply> {
  try {
    if (learningValue(deps.settings(), "autoLink") !== true) return okReply(request, null);
    const doc = deps.readDoc(request.canvasId);
    if (!canvasPluginOn(doc.xuegen.plugins, "link")) return okReply(request, null);
    const node = doc.nodes.find((item) => item.id === request.nodeId);
    if (node === undefined) return okReply(request, null);
    if (!isCardKind(node.xuegen.kind)) {
      return okReply(request, null);
    }
    const candidates = linkCandidates(doc, node);
    if (candidates.length === 0) return okReply(request, null);
    const prompt = linkPrompt({ doc, node, candidates });
    if (prompt.order.length === 0) return okReply(request, null);
    const result = await completeValidated(deps, prompt.systemPrompt, prompt.user, (raw) =>
      parseLinkResult(raw, prompt.order.length),
    );
    if (!result.ok) return failReply(request, `没连出来：${result.reason}`);
    if (result.value.to === null) return okReply(request, null);
    const chosen = prompt.order[result.value.to - 1];
    if (chosen === undefined) return okReply(request, null);
    const latest = deps.readDoc(request.canvasId);
    if (!canvasPluginOn(latest.xuegen.plugins, "link")) return okReply(request, null);
    const latestNew = latest.nodes.find((item) => item.id === request.nodeId);
    const latestOld = latest.nodes.find((item) => item.id === chosen.id);
    if (latestNew === undefined || latestOld === undefined) return okReply(request, null);
    if (!isCardKind(latestNew.xuegen.kind)) {
      return okReply(request, null);
    }
    const latestCandidates = linkCandidates(latest, latestNew);
    if (!latestCandidates.some((item) => item.id === chosen.id)) return okReply(request, null);
    const at = deps.now();
    const edge: CanvasDocEdge = {
      id: uniqueId(deps, latest, "e"),
      fromNode: chosen.id,
      toNode: request.nodeId,
      label: result.value.label,
      color: AI_LINK_COLOR,
      xuegen: { by: "ai", why: result.value.reason, at },
    };
    deps.patchDoc(request.canvasId, { addEdges: [edge] }, at);
    return okReply(request, edge.id);
  } catch (error) {
    return failReply(request, error instanceof Error ? error.message : String(error));
  }
}
