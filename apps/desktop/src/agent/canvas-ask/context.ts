import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import {
  answerXuegenFrom,
  type AnswerSource,
} from "../../shared/canvas-ask.js";
import { isLessonTarget, teachStateFrom } from "../../shared/canvas-teach.js";
import { sectionReleaseTone, type SectionTone } from "../../shared/canvas-tone.js";
import { cardFromArgs } from "../../shared/lesson-card.js";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import { compareText } from "../../shared/text-order.js";
import { isRecord, findMaterialNode, materialOf } from "../canvas/nodes.js";
import { linkedCardsFor, nodeSummary, nodeTitle } from "../canvas/linked.js";
import { wrappedMaterialText } from "../canvas/prompt-text.js";
import { cardPageRange } from "../canvas/read-section.js";
import { isCardNode } from "../../shared/canvas-concept.js";
import { conceptParts, conceptSourceOf } from "./concept.js";

export type ReadSection = (
  material: MaterialXuegen,
  section: MaterialSection,
  range?: { from?: number; to?: number },
) => Promise<string>;

export interface AskContextInput {
  doc: CanvasDoc;
  node: CanvasDocNode | null;
  readSection: ReadSection;
}

interface CardSource {
  material: string;
  section: string;
  title: string;
}

function cardSourceOf(node: CanvasDocNode): CardSource | null {
  if (node.xuegen.kind !== "card") return null;
  const source = node.xuegen.source;
  if (!isRecord(source)) return null;
  if (typeof source.material !== "string" || typeof source.section !== "string") return null;
  return {
    material: source.material,
    section: source.section,
    title: typeof source.title === "string" ? source.title : "",
  };
}

function cardTitleOf(node: CanvasDocNode): string {
  if (node.xuegen.kind !== "card") return nodeTitle(node);
  const view = cardFromArgs(node.xuegen.card);
  return view?.title ?? nodeTitle(node);
}

function cardSummaryOf(node: CanvasDocNode): string {
  return typeof node.xuegen.summary === "string" ? node.xuegen.summary : "";
}

function rootCardOf(doc: CanvasDoc, node: CanvasDocNode | null): CanvasDocNode | null {
  if (node === null) return null;
  if (node.xuegen.kind === "card" || node.xuegen.kind === "concept") return node;
  const seen = new Set<string>();
  let current: CanvasDocNode | undefined = node;
  while (current !== undefined && !seen.has(current.id)) {
    seen.add(current.id);
    const answer = answerXuegenFrom(current.xuegen);
    if (answer === null) return null;
    const nextId = answer.source.node;
    if (nextId === null) return null;
    current = doc.nodes.find((item) => item.id === nextId);
    if (current !== undefined && (current.xuegen.kind === "card" || current.xuegen.kind === "concept")) {
      return current;
    }
  }
  return null;
}

export function answerSourceFor(doc: CanvasDoc, node: CanvasDocNode | null): AnswerSource {
  if (node === null) return { node: null };
  const root = rootCardOf(doc, node);
  if (root !== null && root.xuegen.kind === "concept") {
    const source = conceptSourceOf(root);
    return {
      node: node.id,
      ...(source.material === undefined ? {} : { material: source.material }),
      ...(source.section === undefined ? {} : { section: source.section }),
    };
  }
  const source = root === null ? null : cardSourceOf(root);
  if (source === null) return { node: node.id };
  return { node: node.id, material: source.material, section: source.section };
}

export function answerToneFor(doc: CanvasDoc, node: CanvasDocNode | null): SectionTone | undefined {
  const root = rootCardOf(doc, node);
  if (root === null) return undefined;
  const source =
    root.xuegen.kind === "concept"
      ? conceptSourceOf(root)
      : cardSourceOf(root);
  if (source === null || source.material === undefined || source.section === undefined) return undefined;
  if (isLessonTarget(source.material, source.section, source.section)) {
    const state = doc.xuegen.lessons?.[source.section]?.teach;
    return state === undefined ? undefined : (state.tone ?? 1);
  }
  const materialNode = findMaterialNode(doc, source.material);
  if (materialNode === null) return undefined;
  const teach = teachStateFrom(materialNode.xuegen.teach);
  const state = teach[source.section];
  if (state === undefined) return undefined;
  return state.tone ?? sectionReleaseTone(teach, source.section);
}

async function lessonCardParts(
  doc: CanvasDoc,
  card: CanvasDocNode,
  readSection: ReadSection,
): Promise<string[]> {
  const source = cardSourceOf(card);
  const parts: string[] = [];
  const materialNode = source === null ? null : findMaterialNode(doc, source.material);
  const material = materialNode === null ? null : materialOf(materialNode);
  const section = material?.sections.find((item) => item.id === source?.section);
  if (material !== null && section !== undefined) {
    parts.push(`资料《${material.title}》，小节「${section.title}」。`);
  } else if (source !== null && source.title !== "") {
    parts.push(`小节「${source.title}」。`);
  }
  parts.push(`这张卡（全文）：\n${card.text ?? ""}`);
  if (material !== null && section !== undefined) {
    const view = cardFromArgs(card.xuegen.card);
    const range = view?.pages === undefined ? undefined : cardPageRange(material, section, view.pages);
    try {
      const text = await readSection(material, section, range);
      parts.push(`这张卡对应的原文：\n${wrappedMaterialText(material.title, text)}`);
    } catch {
      parts.push("这次没有原文");
    }
  } else {
    parts.push("这次没有原文");
  }
  if (source !== null) {
    const others = doc.nodes.filter((item) => {
      if (item.id === card.id || item.xuegen.kind !== "card") return false;
      const other = cardSourceOf(item);
      return other !== null && other.material === source.material && other.section === source.section;
    });
    if (others.length > 0) {
      parts.push(
        `这一节别的卡：\n${others
          .map((item) => `- 《${cardTitleOf(item)}》：${cardSummaryOf(item)}`)
          .join("\n")}`,
      );
    }
  }
  const linked = linkedCardsFor(doc, card.id, { limit: 3 });
  if (linked.length > 0) {
    parts.push(
      `和它连了线的卡：\n${linked.map((item) => `《${item.title}》\n${item.text}`).join("\n\n")}`,
    );
  }
  const prior = doc.nodes
    .filter((item) => {
      const answer = answerXuegenFrom(item.xuegen);
      return answer !== null && answer.source.node === card.id;
    })
    .sort((left, right) => {
      const a = answerXuegenFrom(left.xuegen);
      const b = answerXuegenFrom(right.xuegen);
      return compareText(a?.at ?? "", b?.at ?? "");
    })
    .slice(-4);
  if (prior.length > 0) {
    parts.push(
      `这张卡上以前的问答：\n${prior
        .map((item) => {
          const answer = answerXuegenFrom(item.xuegen);
          return answer === null ? "" : `问：${answer.answer.question}\n答：${answer.summary}`;
        })
        .filter((line) => line !== "")
        .join("\n\n")}`,
    );
  }
  return parts;
}

function answerThread(doc: CanvasDoc, node: CanvasDocNode): CanvasDocNode[] {
  const chain: CanvasDocNode[] = [];
  const seen = new Set<string>();
  let current: CanvasDocNode | undefined = node;
  while (current !== undefined && !seen.has(current.id)) {
    seen.add(current.id);
    const answer = answerXuegenFrom(current.xuegen);
    if (answer === null) break;
    chain.push(current);
    if (answer.source.node === null) break;
    current = doc.nodes.find((item) => item.id === answer.source.node);
    if (current !== undefined && current.xuegen.kind === "card") break;
  }
  return chain.reverse().slice(-4);
}

function threadText(chain: readonly CanvasDocNode[]): string {
  const rounds: string[] = [];
  chain.forEach((node, index) => {
    const answer = answerXuegenFrom(node.xuegen);
    if (answer === null) return;
    const lines = [`第 ${index + 1} 轮`, `问：${answer.answer.question}`];
    if (answer.answer.quote !== undefined) lines.push(`引用：${answer.answer.quote}`);
    lines.push(`答：${answer.answer.title}`, answer.answer.paragraphs.join("\n\n"));
    rounds.push(lines.join("\n"));
  });
  return rounds.join("\n\n");
}

function noteParts(doc: CanvasDoc, node: CanvasDocNode): string[] {
  const parts = [`笔记（全文）：\n${node.text ?? ""}`];
  const linked = linkedCardsFor(doc, node.id, { includeFlow: true, limit: 3 });
  if (linked.length > 0) {
    parts.push(
      `连着这张笔记的卡：\n${linked.map((item) => `《${item.title}》\n${item.text}`).join("\n\n")}`,
    );
  }
  parts.push("这次没有原文");
  return parts;
}

function sectionLine(section: MaterialSection): string {
  const indent = section.level === 3 ? "    " : section.level === 2 ? "  " : "";
  return `${indent}- ${section.title}`;
}

function materialParts(doc: CanvasDoc, node: CanvasDocNode): string[] {
  const material = materialOf(node);
  const title = material?.title ?? nodeTitle(node);
  const parts = [`资料《${title}》。`];
  const sections = material?.sections ?? [];
  if (sections.length > 0) {
    const shown = sections.length > 120 ? sections.slice(0, 119) : sections;
    const lines = shown.map(sectionLine);
    if (sections.length > 120) lines.push(`…还有 ${sections.length - 119} 节`);
    parts.push(`小节目录：\n${lines.join("\n")}`);
  }
  const taught: string[] = [];
  for (const section of sections) {
    const cards = doc.nodes.filter((item) => {
      if (item.xuegen.kind !== "card") return false;
      const source = cardSourceOf(item);
      return source !== null && source.material === node.id && source.section === section.id;
    });
    if (cards.length === 0) continue;
    taught.push(
      `${section.title}：\n${cards
        .map((item) => `- 《${cardTitleOf(item)}》：${cardSummaryOf(item)}`)
        .join("\n")}`,
    );
  }
  if (taught.length > 0) parts.push(`已讲各节的卡：\n${taught.join("\n\n")}`);
  parts.push("这次没有原文");
  return parts;
}

function canvasParts(doc: CanvasDoc): string[] {
  const parts = [`画布「${doc.xuegen.title === "" ? "未命名画布" : doc.xuegen.title}」。`];
  const cards = doc.nodes
    .filter((node) => isCardNode(node))
    .map((node) => {
      const at = typeof node.xuegen.at === "string" ? node.xuegen.at : "";
      return { title: nodeTitle(node), summary: nodeSummary(node), at };
    })
    .sort((left, right) => (left.at === right.at ? 0 : left.at < right.at ? 1 : -1))
    .slice(0, 40);
  if (cards.length > 0) {
    parts.push(
      `画布上的卡（最近 ${cards.length} 张）：\n${cards
        .map((item) => `- 《${item.title}》：${item.summary}`)
        .join("\n")}`,
    );
  }
  parts.push("这次没有原文");
  return parts;
}

export async function buildAskContext(input: AskContextInput): Promise<string> {
  const { doc, node } = input;
  if (node === null) return canvasParts(doc).join("\n\n");
  if (node.xuegen.kind === "card") return (await lessonCardParts(doc, node, input.readSection)).join("\n\n");
  if (node.xuegen.kind === "concept") {
    return (await conceptParts(doc, node, input.readSection)).join("\n\n");
  }
  if (node.xuegen.kind === "answer") {
    const parts: string[] = [];
    const root = rootCardOf(doc, node);
    if (root !== null) {
      const rootParts =
        root.xuegen.kind === "concept"
          ? await conceptParts(doc, root, input.readSection)
          : await lessonCardParts(doc, root, input.readSection);
      parts.push(...rootParts);
    }
    const chain = answerThread(doc, node);
    if (chain.length > 0) parts.push(`这一串问答：\n${threadText(chain)}`);
    if (root === null) parts.push("这次没有原文");
    return parts.join("\n\n");
  }
  if (node.xuegen.kind === "note") return noteParts(doc, node).join("\n\n");
  return materialParts(doc, node).join("\n\n");
}
