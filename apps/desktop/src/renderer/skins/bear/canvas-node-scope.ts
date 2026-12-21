/* eslint-disable react-hooks/refs */
import { useRef } from "react";
import type { CanvasNote } from "@shared/lesson-canvas.js";
import type { ArticleCard, ArticleView } from "../../core/lesson-article/cards.js";
import type { ArticleNote } from "../../core/lesson-article/layout.js";
import { paneKey } from "../../core/lesson-article/stack.js";
import type { NodeArticle } from "../../core/lesson-article/use-article.js";
import type { ParagraphAsk } from "../../core/lesson-article/use-lesson-asks.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";

interface Latest {
  current: NodeArticle;
}

interface ScopedCache {
  signature: string;
  article: NodeArticle;
}

function sameAsks(left: readonly ParagraphAsk[], right: readonly ParagraphAsk[]): boolean {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  return left.every((ask, index) => {
    const other = right[index];
    return (
      other !== undefined &&
      ask.paragraph === other.paragraph &&
      ask.question === other.question &&
      ask.answer === other.answer &&
      ask.error === other.error &&
      ask.at === other.at
    );
  });
}

function sameArticleNote(left: ArticleNote, right: ArticleNote): boolean {
  return (
    left.key === right.key &&
    left.cardN === right.cardN &&
    left.question === right.question &&
    left.answer === right.answer &&
    left.streaming === right.streaming
  );
}

function sameCanvasNote(left: CanvasNote, right: CanvasNote): boolean {
  return (
    left.id === right.id &&
    left.parent === right.parent &&
    left.paragraph === right.paragraph &&
    left.quote === right.quote &&
    left.text === right.text &&
    left.shape === right.shape
  );
}

function sameNode(left: CanvasNodeView, right: CanvasNodeView): boolean {
  if (left === right) return true;
  if (left.id !== right.id || left.kind !== right.kind) return false;
  switch (left.kind) {
    case "card":
      return right.kind === "card" && left.card === right.card;
    case "ask":
      return (
        right.kind === "ask" &&
        left.cardId === right.cardId &&
        left.paragraph === right.paragraph &&
        sameAsks(left.asks, right.asks)
      );
    case "question":
      return right.kind === "question" && left.cardId === right.cardId && sameArticleNote(left.note, right.note);
    case "note":
      return right.kind === "note" && sameCanvasNote(left.note, right.note);
    case "root":
      return right.kind === "root" && left.title === right.title;
  }
}

export function useStableNodes(nodes: readonly CanvasNodeView[]): CanvasNodeView[] {
  const cache = useRef(new Map<string, CanvasNodeView>());
  const list = useRef<CanvasNodeView[]>([]);
  const nextCache = new Map<string, CanvasNodeView>();
  const stable: CanvasNodeView[] = [];
  for (const node of nodes) {
    const previous = cache.current.get(node.id);
    const kept = previous !== undefined && sameNode(previous, node) ? previous : node;
    nextCache.set(node.id, kept);
    stable.push(kept);
  }
  cache.current = nextCache;
  const previousList = list.current;
  if (previousList.length === stable.length && stable.every((node, index) => node === previousList[index])) {
    return previousList;
  }
  list.current = stable;
  return stable;
}

function bookActive(article: NodeArticle, card: ArticleCard): boolean {
  const pages = card.card.pages;
  if (pages === undefined) return false;
  return article.stack.activeLinks.has(`-1:${paneKey({ kind: "book", from: pages.from, to: pages.to })}`);
}

function cardSignature(article: NodeArticle, card: ArticleCard): string {
  const question = card.card.check ?? null;
  const check = question === null ? null : article.checks.get(card.card.n, question);
  return JSON.stringify([
    card.toolCallId,
    article.asks.notesOf(card),
    check,
    article.reviews.stateOf(card),
    article.reviews.dismissed(card),
    bookActive(article, card),
  ]);
}

function buildNodeArticle(latest: Latest): NodeArticle {
  return {
    checks: {
      get: (n, question) => latest.current.checks.get(n, question),
      setDraft: (n, question, text) => latest.current.checks.setDraft(n, question, text),
      submit: (n, question) => latest.current.checks.submit(n, question),
      hint: (n, question) => latest.current.checks.hint(n, question),
      skip: (n, question) => latest.current.checks.skip(n, question),
      takeReport: () => latest.current.checks.takeReport(),
    },
    asks: {
      notesOf: (card) => latest.current.asks.notesOf(card),
      ask: (card, paragraph, question) => latest.current.asks.ask(card, paragraph, question),
      busy: (card, paragraph) => latest.current.asks.busy(card, paragraph),
    },
    reviews: {
      stateOf: (card) => latest.current.reviews.stateOf(card),
      dismissed: (card) => latest.current.reviews.dismissed(card),
      dismiss: (card) => latest.current.reviews.dismiss(card),
      fix: (card) => latest.current.reviews.fix(card),
      fixedCount: () => latest.current.reviews.fixedCount(),
    },
    stack: {
      get panes() {
        return latest.current.stack.panes;
      },
      open: (target, fromIndex, linkKey) => latest.current.stack.open(target, fromIndex, linkKey),
      close: (index) => latest.current.stack.close(index),
      closeAll: () => latest.current.stack.closeAll(),
      get activeLinks() {
        return latest.current.stack.activeLinks;
      },
    },
  };
}

export function useCardArticles(
  article: NodeArticle,
  cards: readonly ArticleCard[],
): ReadonlyMap<string, NodeArticle> {
  const latest = useRef(article);
  latest.current = article;
  const cache = useRef(new Map<string, ScopedCache>());
  const nextCache = new Map<string, ScopedCache>();
  const scoped = new Map<string, NodeArticle>();
  for (const card of cards) {
    const id = `card:${card.card.n}`;
    const signature = cardSignature(article, card);
    const previous = cache.current.get(id);
    const kept =
      previous !== undefined && previous.signature === signature
        ? previous
        : { signature, article: buildNodeArticle(latest) };
    nextCache.set(id, kept);
    scoped.set(id, kept.article);
  }
  cache.current = nextCache;
  return scoped;
}

export function visibleCards(view: ArticleView | null): ArticleCard[] {
  const current = view?.current ?? null;
  if (view === null || current === null) return [];
  return view.cards.filter((card) => card.card.n <= current.card.n);
}

export function nodeArticleFor(
  node: CanvasNodeView,
  articles: ReadonlyMap<string, NodeArticle>,
): NodeArticle | undefined {
  if (node.kind === "card") return articles.get(node.id);
  if (node.kind === "ask") return articles.get(node.cardId);
  return undefined;
}
