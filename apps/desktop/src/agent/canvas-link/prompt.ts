import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import { LINK_CONTEXT_MAX } from "../../shared/canvas-link.js";
import { findMaterialNode, isRecord, materialOf } from "../canvas/nodes.js";
import { nodeSummary, nodeTitle } from "../canvas/linked.js";

export const CANVAS_LINK_SYSTEM_PROMPT = `读者正在一张画布上学东西，画布上有很多张卡片。刚长出一张新卡。你来看它和前面的某一张卡，有没有一层读者自己多半想不到、点破以后会「怪不得」的关系。有，就连一条线，写明关系；没有，就不连。

- 值得连的只有这几种：
  1. 看着不同，其实是同一个想法换了场合；
  2. 在同一件事上做法正好相反；
  3. 前面那张留下的问题或坏处，正好被新卡解决，或者反过来。
- 这些不连：主题相近；用到同一个词或同一个公式；新卡用到前面讲的东西，或把它讲得更细；顺着讲下来的上一步下一步；卡里已经明说了的关系。
- 先在两张卡里各找一句原话，能说明这层关系；找不到就不连。两句话的意思不许改，尤其是谁等谁、谁先谁后、谁导致谁。
- strength：5 = 点破以后读者对两张卡都会懂得更深；4 = 有用但不意外；3 以下 = 只是有点关系。大多数新卡应该不连，拿不准就不连。
- 最多挑一张。
- label：线上的字，2 到 10 个字，直接说关系，例如「反过来的流」「同一招换个地方」；不写「相关」「联系」「对比」这种空话。
- reason：1 到 2 句，不超过 80 字，先说前面那个怎样，再说现在这个怎样，最后说怎么对上。用大白话和卡里的概念名，不提「这张卡」「新卡」和编号。
- 数学用 $…$，代码用反引号。label 里不用数学和代码。

只输出 JSON。连：{"to":编号,"from_quote":"前面那张里的一句原话","new_quote":"新卡里的一句原话","strength":5,"label":"","reason":""}；不连：{"to":null}
`;

export interface LinkPromptInput {
  doc: CanvasDoc;
  node: CanvasDocNode;
  candidates: readonly CanvasDocNode[];
}

interface CandidateBlock {
  node: CanvasDocNode;
  text: string;
}

function atOf(node: CanvasDocNode): string | null {
  const at = node.xuegen.at;
  return typeof at === "string" && at !== "" ? at : null;
}

function sortedCandidates(candidates: readonly CanvasDocNode[]): CanvasDocNode[] {
  const indexed = candidates.map((node, index) => ({ node, index, at: atOf(node) }));
  indexed.sort((left, right) => {
    if (left.at === null && right.at === null) return left.index - right.index;
    if (left.at === null) return -1;
    if (right.at === null) return 1;
    if (left.at !== right.at) return left.at < right.at ? -1 : 1;
    return left.index - right.index;
  });
  return indexed.map((item) => item.node);
}

function sectionTitleOf(doc: CanvasDoc, node: CanvasDocNode): string {
  if (node.xuegen.kind === "answer") return "回答读者的提问";
  if (node.xuegen.kind === "concept") return typeof node.xuegen.title === "string" ? node.xuegen.title : "";
  const source = isRecord(node.xuegen.source) ? node.xuegen.source : {};
  if (typeof source.title === "string" && source.title.trim() !== "") return source.title.trim();
  if (typeof source.material === "string" && typeof source.section === "string") {
    const materialNode = findMaterialNode(doc, source.material);
    const material = materialNode === null ? null : materialOf(materialNode);
    const section = material?.sections.find((item) => item.id === source.section);
    if (section !== undefined) return section.title;
  }
  return "";
}

function labelOf(doc: CanvasDoc, node: CanvasDocNode): string {
  if (node.xuegen.kind === "answer") return "回答读者的提问";
  if (node.xuegen.kind === "concept") return "概念页";
  const title = sectionTitleOf(doc, node);
  return title === "" ? "小节" : `小节「${title}」`;
}

function summaryLine(node: CanvasDocNode): string {
  return `《${nodeTitle(node)}》：${nodeSummary(node)}`;
}

function fitBlocks(doc: CanvasDoc, candidates: readonly CanvasDocNode[]): CandidateBlock[] {
  const blocks: CandidateBlock[] = sortedCandidates(candidates).map((node) => ({
    node,
    text: node.text ?? "",
  }));
  let total = blocks.reduce((sum, block) => sum + block.text.length, 0);
  for (const block of blocks) {
    if (total <= LINK_CONTEXT_MAX) break;
    total -= block.text.length;
    block.text = summaryLine(block.node);
    total += block.text.length;
  }
  while (total > LINK_CONTEXT_MAX && blocks.length > 0) {
    const removed = blocks.shift();
    if (removed !== undefined) total -= removed.text.length;
  }
  return blocks;
}

export function linkPrompt(input: LinkPromptInput): {
  systemPrompt: string;
  user: string;
  order: CanvasDocNode[];
} {
  const blocks = fitBlocks(input.doc, input.candidates);
  const list = blocks
    .map((block, index) => `[${index + 1}] ${labelOf(input.doc, block.node)}\n${block.text}`)
    .join("\n\n");
  const user = [
    "画布上前面的卡：",
    "",
    list,
    "",
    "----",
    "",
    "新卡：",
    input.node.text ?? "",
    "",
    "只输出一个 JSON 对象，不要代码块，不要别的字。",
  ].join("\n");
  return {
    systemPrompt: CANVAS_LINK_SYSTEM_PROMPT,
    user,
    order: blocks.map((block) => block.node),
  };
}
