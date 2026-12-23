import type { CanvasGradeReply, CanvasGradeRequest } from "../../shared/canvas-ask.js";
import { parseCardTries } from "../../shared/canvas-ask.js";
import { cardFromArgs } from "../../shared/lesson-card.js";
import { isRecord, findMaterialNode, materialOf } from "../canvas/nodes.js";
import { wrappedMaterialText } from "../canvas/prompt-text.js";
import { cardPageRange } from "../canvas/read-section.js";
import { completeValidated } from "../canvas/limit.js";
import type { CanvasGradeDeps } from "./deps.js";
import { parseGradeResult, type ParsedGradeResult } from "./parse.js";
import { gradePrompt } from "./prompt.js";

function failReply(request: CanvasGradeRequest, error: string): CanvasGradeReply {
  return { type: "canvas-grade-reply", requestId: request.requestId, ok: false, error };
}

function shorterText(first: ParsedGradeResult, second: ParsedGradeResult): ParsedGradeResult {
  return [...second.text].length < [...first.text].length ? second : first;
}

export async function runCanvasGrade(
  request: CanvasGradeRequest,
  deps: CanvasGradeDeps,
): Promise<CanvasGradeReply> {
  try {
    const doc = deps.readDoc(request.canvasId);
    const node = doc.nodes.find((item) => item.id === request.nodeId);
    if (node === undefined) return failReply(request, "找不到这张卡");
    if (node.xuegen.kind !== "card") return failReply(request, "这张卡不是讲解卡");
    const view = cardFromArgs(node.xuegen.card);
    if (view === null) return failReply(request, "这张卡格式不对");
    if (view.check === undefined || view.check.trim() === "") {
      return failReply(request, "这张卡没有想一想");
    }
    const source = isRecord(node.xuegen.source) ? node.xuegen.source : {};
    const materialId = typeof source.material === "string" ? source.material : "";
    const sectionId = typeof source.section === "string" ? source.section : "";
    const materialNode = materialId === "" ? null : findMaterialNode(doc, materialId);
    const material = materialNode === null ? null : materialOf(materialNode);
    const section = material?.sections.find((item) => item.id === sectionId);
    let sectionText: string | undefined;
    if (material !== null && section !== undefined) {
      const range = view.pages === undefined ? undefined : cardPageRange(material, section, view.pages);
      try {
        const text = await deps.readSection(material, section, range);
        sectionText = wrappedMaterialText(material.title, text);
      } catch {
        sectionText = undefined;
      }
    }
    const answer = request.answer.trim();
    const priorTries = parseCardTries(node.xuegen.tries).slice(-3);
    const prompt = gradePrompt({
      ...(material !== null && section !== undefined
        ? { materialTitle: material.title, sectionTitle: section.title }
        : {}),
      cardText: node.text ?? "",
      ...(sectionText === undefined ? {} : { sectionText }),
      question: view.check,
      priorTries,
      answer,
    });
    const result = await completeValidated(
      deps,
      prompt.systemPrompt,
      prompt.user,
      parseGradeResult,
      shorterText,
    );
    if (!result.ok) return failReply(request, `没批出来：${result.reason}`);
    const { verdict, text } = result.value;
    const latest = deps.readDoc(request.canvasId);
    const latestNode = latest.nodes.find((item) => item.id === request.nodeId);
    if (latestNode === undefined) return failReply(request, "这张卡已经不在画布上了");
    const at = deps.now();
    const nextTries = [...parseCardTries(latestNode.xuegen.tries), { answer, verdict, text, at }].slice(-5);
    deps.patchDoc(
      request.canvasId,
      { setNodes: [{ id: request.nodeId, xuegen: { tries: nextTries } }] },
      at,
    );
    return { type: "canvas-grade-reply", requestId: request.requestId, ok: true, verdict, text };
  } catch (error) {
    return failReply(request, error instanceof Error ? error.message : String(error));
  }
}
