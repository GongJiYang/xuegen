import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import { isFoldNode, lessonLabelOf, type FoldXuegen } from "@shared/canvas-fold.js";
import { lessonContentOf } from "@shared/canvas-lesson-content.js";
import type { SectionTone } from "@shared/canvas-tone.js";
import { canvasStrings } from "./strings.js";
import { lessonCardMetaMap } from "./teach-view.js";

export interface FoldBinding {
  foldInfos?: ReadonlyMap<string, FoldCardInfo> | undefined;
  onToggleFold?: ((id: string, open: boolean) => void) | undefined;
}

export interface FoldCardInfo {
  head: string;
  title: string;
  cards: number;
  asked: number;
  open: boolean;
  tone: SectionTone;
}

export function foldDateText(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${month}-${day}`;
}

function infoOf(
  doc: CanvasDoc,
  fold: CanvasDocNode & { xuegen: FoldXuegen },
  tone: SectionTone,
): FoldCardInfo {
  const content = lessonContentOf(doc, fold.xuegen.lesson);
  const cards = content.cards.length;
  const asked = content.cards.reduce((total, card) => total + card.asks.length, 0);
  const entry = doc.xuegen.lessons?.[fold.xuegen.lesson];
  const date = foldDateText(entry?.finish?.at ?? fold.xuegen.at);
  const count = canvasStrings.foldCards(cards) + (asked > 0 ? `，${canvasStrings.foldAsked(asked)}` : "");
  const head = [
    `${lessonLabelOf(fold.xuegen.lesson)} ${canvasStrings.foldLearned}`,
    date,
    count,
  ].filter((part) => part !== "").join(" · ");
  return {
    head,
    title: entry?.topic ?? "",
    cards,
    asked,
    open: fold.xuegen.open,
    tone,
  };
}

export function foldCardInfosOf(doc: CanvasDoc): Map<string, FoldCardInfo> {
  const out = new Map<string, FoldCardInfo>();
  const meta = lessonCardMetaMap(doc);
  for (const node of doc.nodes) {
    if (!isFoldNode(node)) continue;
    const firstCardId = lessonContentOf(doc, node.xuegen.lesson).cards[0]?.nodeId;
    const tone = firstCardId === undefined ? 1 : (meta.get(firstCardId)?.tone ?? 1);
    out.set(node.id, infoOf(doc, node, tone));
  }
  return out;
}
