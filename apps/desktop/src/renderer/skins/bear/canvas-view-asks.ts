/* eslint-disable react-hooks/refs */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { CanvasState } from "@shared/lesson-canvas.js";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleNote } from "../../core/lesson-article/layout.js";
import type { LessonAsks } from "../../core/lesson-article/use-lesson-asks.js";
import {
  asksOverlay,
  foldAsks,
  sameAskTarget,
  type AsksFoldResult,
  type CanvasAskTarget,
  type CardAskCounts,
  type ExpandedAsk,
} from "../../core/lesson-canvas/asks-fold.js";
import type { CanvasEdgeView, CanvasNodeView } from "../../core/lesson-canvas/graph.js";

function askCountsOf(
  asks: LessonAsks,
  cards: readonly ArticleCard[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const card of cards) {
    for (const ask of asks.notesOf(card)) {
      const key = `${card.card.n}|${ask.paragraph}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

function questionCountsOf(questions: readonly ArticleNote[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const note of questions) counts.set(note.cardN, (counts.get(note.cardN) ?? 0) + 1);
  return counts;
}

function parseAskKey(key: string): { cardN: number; paragraph: number } | null {
  const [cardText, paragraphText] = key.split("|");
  const cardN = Number(cardText);
  const paragraph = Number(paragraphText);
  if (!Number.isFinite(cardN) || !Number.isFinite(paragraph)) return null;
  return { cardN, paragraph };
}

function useViewportWidth(viewportRef: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const update = (): void => {
      setWidth((previous) => (previous === element.clientWidth ? previous : element.clientWidth));
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewportRef]);
  return width;
}

function hasDraft(viewportRef: RefObject<HTMLElement | null>, target: CanvasAskTarget): boolean {
  if (target.kind !== "ask") return false;
  const root = viewportRef.current;
  if (root === null) return false;
  const id = `ask:${target.cardN}:${target.paragraph}`;
  const slot = root.querySelector<HTMLElement>(`[data-node-slot="${id}"]`);
  const area = slot?.querySelector<HTMLTextAreaElement>("textarea");
  return area !== null && area !== undefined && area.value.trim() !== "";
}

export interface CanvasAsks {
  expanded: ExpandedAsk | null;
  expandedTarget: CanvasAskTarget | null;
  overlay: boolean;
  openEntries: readonly { n: number; paragraph: number }[];
  requestExpanded: (next: ExpandedAsk | null) => boolean;
  toggleAsk: (card: ArticleCard, paragraph: number) => void;
  toggleSection: (card: ArticleCard) => void;
}

export function useCanvasAsks({
  asks,
  visible,
  questions,
  viewOnly,
  lessonKey,
  viewportRef,
  scale,
}: {
  asks: LessonAsks;
  visible: readonly ArticleCard[];
  questions: readonly ArticleNote[];
  viewOnly: boolean;
  lessonKey: string | null;
  viewportRef: RefObject<HTMLElement | null>;
  scale: number;
}): CanvasAsks {
  const [expanded, setExpanded] = useState<ExpandedAsk | null>(null);
  const expandedRef = useRef<ExpandedAsk | null>(null);
  const applyExpanded = useCallback((next: ExpandedAsk | null): void => {
    expandedRef.current = next;
    setExpanded(next);
  }, []);
  const requestExpanded = useCallback(
    (next: ExpandedAsk | null): boolean => {
      const current = expandedRef.current;
      if (next !== null && current !== null && sameAskTarget(current.target, next.target)) {
        if (next.mode === "user" && current.mode !== "user") applyExpanded(next);
        return true;
      }
      if (current !== null && hasDraft(viewportRef, current.target)) return false;
      applyExpanded(next);
      return true;
    },
    [applyExpanded, viewportRef],
  );
  const toggleAsk = useCallback(
    (card: ArticleCard, paragraph: number): void => {
      const target: CanvasAskTarget = { kind: "ask", cardN: card.card.n, paragraph };
      const current = expandedRef.current;
      if (current !== null && sameAskTarget(current.target, target)) {
        requestExpanded(null);
        return;
      }
      requestExpanded({ target, mode: "user" });
    },
    [requestExpanded],
  );
  const toggleSection = useCallback(
    (card: ArticleCard): void => {
      const target: CanvasAskTarget = { kind: "section", cardN: card.card.n };
      const current = expandedRef.current;
      if (current !== null && sameAskTarget(current.target, target)) {
        requestExpanded(null);
        return;
      }
      requestExpanded({ target, mode: "user" });
    },
    [requestExpanded],
  );

  const [previousLessonKey, setPreviousLessonKey] = useState(lessonKey);
  if (previousLessonKey !== lessonKey) {
    setPreviousLessonKey(lessonKey);
    applyExpanded(null);
  }
  const askCounts = useMemo(() => askCountsOf(asks, visible), [asks, visible]);
  const questionCounts = useMemo(() => questionCountsOf(questions), [questions]);
  const baselineRef = useRef<{
    lessonKey: string | null;
    asks: Map<string, number>;
    questions: Map<number, number>;
  } | null>(null);
  useEffect(() => {
    const previous = baselineRef.current;
    baselineRef.current = {
      lessonKey,
      asks: new Map(askCounts),
      questions: new Map(questionCounts),
    };
    if (previous === null || previous.lessonKey !== lessonKey) return;
    if (viewOnly) return;
    let newQuestionCardN: number | null = null;
    for (const [cardN, count] of questionCounts) {
      if (count > (previous.questions.get(cardN) ?? 0)) newQuestionCardN = cardN;
    }
    let newAsk: { cardN: number; paragraph: number } | null = null;
    for (const [key, count] of askCounts) {
      if (count <= (previous.asks.get(key) ?? 0)) continue;
      const parsed = parseAskKey(key);
      if (parsed !== null) newAsk = parsed;
    }
    if (newQuestionCardN !== null) {
      requestExpanded({ target: { kind: "section", cardN: newQuestionCardN }, mode: "auto" });
    } else if (newAsk !== null) {
      requestExpanded({
        target: { kind: "ask", cardN: newAsk.cardN, paragraph: newAsk.paragraph },
        mode: "auto",
      });
    }
  }, [askCounts, questionCounts, lessonKey, viewOnly, requestExpanded]);

  const [previousViewOnly, setPreviousViewOnly] = useState(viewOnly);
  if (previousViewOnly !== viewOnly) {
    setPreviousViewOnly(viewOnly);
    if (viewOnly) applyExpanded(null);
  }

  useEffect(() => {
    if (expanded === null) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      requestExpanded(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded, requestExpanded]);

  const viewportWidth = useViewportWidth(viewportRef);
  const overlay = asksOverlay(viewportWidth, scale);
  const expandedTarget = expanded?.target ?? null;
  const openEntries = useMemo(
    () =>
      expandedTarget !== null && expandedTarget.kind === "ask"
        ? [{ n: expandedTarget.cardN, paragraph: expandedTarget.paragraph }]
        : [],
    [expandedTarget],
  );
  return { expanded, expandedTarget, overlay, openEntries, requestExpanded, toggleAsk, toggleSection };
}

export interface CanvasAsksFold extends AsksFoldResult {
  cardCounts: ReadonlyMap<number, CardAskCounts>;
}

export function useAsksFold({
  nodes,
  edges,
  state,
  expanded,
  overlay,
  cards,
}: {
  nodes: readonly CanvasNodeView[];
  edges: readonly CanvasEdgeView[];
  state: CanvasState;
  expanded: CanvasAskTarget | null;
  overlay: boolean;
  cards: readonly ArticleCard[];
}): CanvasAsksFold {
  const fold = useMemo(
    () => foldAsks({ nodes, edges, state, expanded, overlay }),
    [nodes, edges, state, expanded, overlay],
  );
  const cache = useRef(new Map<number, { signature: string; value: CardAskCounts }>());
  const nextCache = new Map<number, { signature: string; value: CardAskCounts }>();
  const cardCounts = new Map<number, CardAskCounts>();
  for (const card of cards) {
    const n = card.card.n;
    const prefix = `${n}:`;
    const entries: [number, number][] = [];
    for (const [key, value] of fold.paragraphCounts) {
      if (!key.startsWith(prefix)) continue;
      const paragraph = Number(key.slice(prefix.length));
      if (Number.isFinite(paragraph)) entries.push([paragraph, value]);
    }
    entries.sort((left, right) => left[0] - right[0]);
    const section = fold.sectionCounts.get(n) ?? 0;
    const signature = JSON.stringify([section, entries]);
    const previous = cache.current.get(n);
    const value =
      previous !== undefined && previous.signature === signature
        ? previous.value
        : { paragraphs: new Map(entries), section };
    nextCache.set(n, { signature, value });
    cardCounts.set(n, value);
  }
  cache.current = nextCache;
  return { ...fold, cardCounts };
}

