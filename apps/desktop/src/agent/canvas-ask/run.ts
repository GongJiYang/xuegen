import type { CanvasAskReply, CanvasAskRequest } from "../../shared/canvas-ask.js";
import { buildAnswerNode, estimateAnswerHeight } from "../../shared/canvas-ask.js";
import { placeAnswerCard } from "../../shared/canvas-answer-placement.js";
import { completeValidated } from "../canvas/limit.js";
import { patchWithMoves, uniqueId } from "../canvas/nodes.js";
import { answerSourceFor, answerToneFor, buildAskContext } from "./context.js";
import type { CanvasAskDeps } from "./deps.js";
import { parseAskAnswer } from "./parse.js";
import { askPrompt } from "./prompt.js";

function failReply(request: CanvasAskRequest, error: string): CanvasAskReply {
  return { type: "canvas-ask-reply", requestId: request.requestId, ok: false, error };
}

export async function runCanvasAsk(
  request: CanvasAskRequest,
  deps: CanvasAskDeps,
): Promise<CanvasAskReply> {
  try {
    const doc = deps.readDoc(request.canvasId);
    const askedNode =
      request.nodeId === null ? null : (doc.nodes.find((node) => node.id === request.nodeId) ?? null);
    if (request.nodeId !== null && askedNode === null) return failReply(request, "找不到这张卡");
    const question = request.question.trim();
    const quote = request.quote?.trim();
    const context = await buildAskContext({ doc, node: askedNode, readSection: deps.readSection });
    const prompt = askPrompt({
      context,
      question,
      ...(quote === undefined ? {} : { quote }),
      settings: deps.settings(),
    });
    const result = await completeValidated(deps, prompt.systemPrompt, prompt.user, parseAskAnswer);
    if (!result.ok) return failReply(request, `没答出来：${result.reason}`);
    const { title, paragraphs, summary } = result.value;
    const latest = deps.readDoc(request.canvasId);
    const askedLatest =
      request.nodeId === null ? null : (latest.nodes.find((node) => node.id === request.nodeId) ?? null);
    const height = estimateAnswerHeight({
      question,
      ...(quote === undefined ? {} : { quote }),
      paragraphs,
    });
    const placement = placeAnswerCard({
      nodes: latest.nodes,
      askedId: askedLatest?.id ?? null,
      height,
    });
    const nodeId = uniqueId(deps, latest, "a");
    const at = deps.now();
    const tone = answerToneFor(doc, askedNode);
    const node = buildAnswerNode({
      id: nodeId,
      x: placement.x,
      y: placement.y,
      height,
      question,
      ...(quote === undefined ? {} : { quote }),
      title,
      paragraphs,
      summary,
      source: answerSourceFor(doc, askedNode),
      ...(tone === undefined ? {} : { tone }),
      at,
    });
    const edge =
      askedLatest === null
        ? null
        : {
            id: uniqueId(deps, latest, "e"),
            fromNode: askedLatest.id,
            toNode: nodeId,
            xuegen: { by: "flow" as const },
          };
    const patch = patchWithMoves(
      {
        addNodes: [node],
        ...(edge === null ? {} : { addEdges: [edge] }),
      },
      placement.moves,
    );
    deps.patchDoc(request.canvasId, patch, at);
    return { type: "canvas-ask-reply", requestId: request.requestId, ok: true, nodeId };
  } catch (error) {
    return failReply(request, error instanceof Error ? error.message : String(error));
  }
}
