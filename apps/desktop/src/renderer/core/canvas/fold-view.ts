import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import { isFoldNode, lessonLabelOf, type FoldXuegen } from "@shared/canvas-fold.js";
import { lessonContentOf } from "@shared/canvas-lesson-content.js";
import type { SectionTone } from "@shared/canvas-tone.js";
import type { CanvasSize } from "../lesson-canvas/layout-scroll.js";
import type { CanvasInsets, CanvasView } from "../lesson-canvas/viewport.js";
import { rectIntersectsArea } from "./ask-view.js";
import { canvasStrings } from "./strings.js";
import { foldCardsPrompt } from "./fold-cards.js";
import { lessonCardMetaMap } from "./teach-view.js";

export interface FoldBinding {
  foldInfos?: ReadonlyMap<string, FoldCardInfo> | undefined;
  onToggleFold?: ((id: string, open: boolean) => void) | undefined;
  visibleIds?: ReadonlySet<string> | undefined;
  onRetryFold?: ((key: string) => Promise<void> | void) | undefined;
  onCheckFold?: ((key: string) => void) | undefined;
  onNotify?: ((message: string) => void) | undefined;
  onMakeCards?: ((slug: string, text: string) => void) | undefined;
  agentReady?: boolean | undefined;
}

export interface FoldCardInfo {
  head: string;
  title: string;
  cards: number;
  asked: number;
  open: boolean;
  tone: SectionTone;
  lessonKey: string;
  slug: string;
  record: string | null;
  cardsPrompt: string | null;
}

export function visibleFoldIdsOf(
  nodes: readonly CanvasDocNode[],
  sizes: ReadonlyMap<string, CanvasSize>,
  view: CanvasView,
  viewport: CanvasSize,
  insets: CanvasInsets,
): Set<string> {
  const out = new Set<string>();
  for (const node of nodes) {
    if (!isFoldNode(node)) continue;
    const size = sizes.get(node.id);
    const rect = {
      x: node.x,
      y: node.y,
      w: size?.w ?? node.width,
      h: size?.h ?? node.height,
    };
    if (rectIntersectsArea(rect, view, viewport, insets)) out.add(node.id);
  }
  return out;
}

export function recordTextForDisplay(text: string): string {
  return text
    .split("\n")
    .filter((line) => !/^\s*!\[\[.*\]\]\s*$/.test(line))
    .join("\n");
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
  const at = fold.xuegen.lesson.indexOf("/");
  const prompt = foldCardsPrompt(doc, fold.xuegen.lesson);
  return {
    head,
    title: entry?.topic ?? "",
    cards,
    asked,
    open: fold.xuegen.open,
    tone,
    lessonKey: fold.xuegen.lesson,
    slug: at < 0 ? fold.xuegen.lesson : fold.xuegen.lesson.slice(0, at),
    record: entry?.finish?.record ?? null,
    cardsPrompt: prompt === "" ? null : prompt,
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
