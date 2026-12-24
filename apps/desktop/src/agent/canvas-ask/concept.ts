import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import { answerXuegenFrom } from "../../shared/canvas-ask.js";
import { parsePagesLabel } from "../../shared/canvas-concept.js";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import { compareText } from "../../shared/text-order.js";
import { findMaterialNode, materialOf } from "../canvas/nodes.js";
import { linkedCardsFor, nodeSummary, nodeTitle } from "../canvas/linked.js";
import { wrappedMaterialText } from "../canvas/prompt-text.js";
import type { ReadSection } from "./context.js";

export function conceptSourceOf(node: CanvasDocNode): { material?: string; section?: string } {
  if (node.xuegen.kind !== "concept") return {};
  const material =
    typeof node.xuegen.material === "string" && node.xuegen.material !== ""
      ? node.xuegen.material
      : undefined;
  const sections = Array.isArray(node.xuegen.sections)
    ? node.xuegen.sections.filter((item): item is string => typeof item === "string" && item !== "")
    : [];
  const section = sections[0];
  return {
    ...(material === undefined ? {} : { material }),
    ...(section === undefined ? {} : { section }),
  };
}

function conceptMaterialSection(
  material: MaterialXuegen,
  node: CanvasDocNode,
  ranges: readonly { from: number; to: number }[],
): MaterialSection | null {
  const ids = Array.isArray(node.xuegen.sections)
    ? node.xuegen.sections.filter((item): item is string => typeof item === "string")
    : [];
  for (const id of ids) {
    const found = material.sections.find((section) => section.id === id);
    if (found !== undefined) return found;
  }
  if (ranges.length > 0) {
    const from = Math.min(...ranges.map((range) => range.from));
    const to = Math.max(...ranges.map((range) => range.to));
    const overlapping = material.sections.find(
      (section) => section.from !== undefined && section.to !== undefined &&
        section.from <= to && from <= section.to,
    );
    if (overlapping !== undefined) return overlapping;
    return { id: "concept", level: 1, title: nodeTitle(node), from, to };
  }
  return material.sections[0] ?? null;
}

export async function conceptParts(
  doc: CanvasDoc,
  node: CanvasDocNode,
  readSection: ReadSection,
): Promise<string[]> {
  const parts: string[] = [];
  const title = nodeTitle(node);
  const summary = nodeSummary(node);
  parts.push(summary === "" ? `概念页《${title}》。` : `概念页《${title}》：${summary}`);
  parts.push(`这张概念页（全文）：\n${node.text ?? ""}`);
  const materialId = typeof node.xuegen.material === "string" ? node.xuegen.material : null;
  const materialNode = materialId === null ? null : findMaterialNode(doc, materialId);
  const material = materialNode === null ? null : materialOf(materialNode);
  const pages = typeof node.xuegen.pages === "string" ? node.xuegen.pages : null;
  const ranges = parsePagesLabel(pages);
  const section = material === null ? null : conceptMaterialSection(material, node, ranges);
  if (material !== null && section !== null) {
    parts.push(
      pages === null
        ? `资料《${material.title}》，小节「${section.title}」。`
        : `资料《${material.title}》，页码 ${pages}。`,
    );
    const range =
      ranges.length === 0
        ? undefined
        : {
            from: Math.min(...ranges.map((item) => item.from)),
            to: Math.max(...ranges.map((item) => item.to)),
          };
    try {
      const text = await readSection(material, section, range);
      parts.push(`这张概念页对应的原文：\n${wrappedMaterialText(material.title, text)}`);
    } catch {
      parts.push("这次没有原文");
    }
  } else {
    parts.push("这次没有原文");
  }
  const linked = linkedCardsFor(doc, node.id, { limit: 3 });
  if (linked.length > 0) {
    parts.push(
      `和它连了线的卡：\n${linked.map((item) => `《${item.title}》\n${item.text}`).join("\n\n")}`,
    );
  }
  const prior = doc.nodes
    .filter((item) => {
      const answer = answerXuegenFrom(item.xuegen);
      return answer !== null && answer.source.node === node.id;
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
