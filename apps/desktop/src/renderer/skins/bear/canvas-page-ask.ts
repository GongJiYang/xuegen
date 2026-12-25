import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import { reveal, type CanvasInsets } from "../../core/lesson-canvas/viewport.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import {
  askTargetTitle,
  learningCardIdForAsk,
  rectInsideArea,
} from "../../core/canvas/ask-view.js";
import {
  ackAskArrival,
  dismissAsk,
  getAskArrivals,
  getAskEntries,
  getAskEntry,
  retryAsk,
  startAsk,
  useAskVersion,
} from "../../core/canvas/ask-store.js";
import type { AnswerSkeletonView } from "./canvas-answer-node.js";
import type { AskContextView } from "./canvas-ask-box.js";
import { sameView } from "./canvas-page-teach-helpers.js";
import { useReadyHintDismiss } from "./canvas-page-ready-hint.js";
import { viewportSize } from "./canvas-view-parts.js";

interface QuoteState {
  text: string;
  nodeId: string;
}

interface AskRecord {
  view: CanvasView;
}

export interface CanvasPageAsk {
  context: AskContextView;
  focusRequest: number;
  answerSkeletons: readonly AnswerSkeletonView[];
  answerReadyNodeId: string | null;
  onClearContext: () => void;
  onSend: (question: string, quote: string | null) => void;
  onFind: (text: string) => void;
  onAskQuote: (text: string, nodeId: string) => void;
  onRetryAnswer: (key: string) => void;
  onDismissAnswer: (key: string) => void;
  onGoAnswerReady: () => void;
}

export function useCanvasPageAsk({
  canvasId,
  doc,
  sizes,
  live,
  viewportRef,
  setView,
  reload,
  selected,
  setSelected,
  learningId,
  recordLearned,
  markMoving,
  displayView,
  visibleInsets,
  onFind,
}: {
  canvasId: string;
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
  setView: (view: CanvasView) => void;
  reload: () => void;
  selected: string | null;
  setSelected: (id: string | null) => void;
  learningId: string | null;
  recordLearned: (id: string) => void;
  markMoving: (ids: readonly string[]) => void;
  displayView: CanvasView;
  visibleInsets: CanvasInsets;
  onFind: (text: string, nodeId: string | null) => void;
}): CanvasPageAsk {
  const linkOn = useCanvasPlugin("link");
  const linkRef = useRef(linkOn);
  useEffect(() => {
    linkRef.current = linkOn;
  }, [linkOn]);
  const version = useAskVersion();
  const [quote, setQuote] = useState<QuoteState | null>(null);
  const [askAll, setAskAll] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const [answerReadyNodeId, setAnswerReadyNodeId] = useState<string | null>(null);
  const reloadedRef = useRef(new Set<string>());
  const recordsRef = useRef(new Map<string, AskRecord>());
  const [lastSelected, setLastSelected] = useState<string | null>(selected);
  if (lastSelected !== selected) {
    setLastSelected(selected);
    setAskAll(false);
  }

  const answerSkeletons = useMemo<AnswerSkeletonView[]>(() => {
    void version;
    return getAskEntries()
      .filter((entry) => entry.canvasId === canvasId)
      .map((entry) => ({ key: entry.key, x: entry.x, y: entry.y, width: entry.width, error: entry.error }));
  }, [version, canvasId]);

  useEffect(() => {
    void version;
    const liveKeys = new Set<string>();
    for (const entry of getAskEntries()) {
      if (entry.canvasId === canvasId) liveKeys.add(entry.key);
    }
    for (const entry of getAskArrivals()) {
      if (entry.canvasId === canvasId) liveKeys.add(entry.key);
    }
    for (const key of [...recordsRef.current.keys()]) {
      if (!liveKeys.has(key)) recordsRef.current.delete(key);
    }
  }, [version, canvasId]);

  useEffect(() => {
    void version;
    const arrivals = getAskArrivals().filter((entry) => entry.canvasId === canvasId);
    for (const arrival of arrivals) {
      const node = doc.nodes.find((entry) => entry.id === arrival.nodeId);
      if (node === undefined) {
        if (!reloadedRef.current.has(arrival.key)) {
          reloadedRef.current.add(arrival.key);
          reload();
        }
        continue;
      }
      reloadedRef.current.delete(arrival.key);
      if (arrival.moves.length > 0) markMoving(arrival.moves.map((move) => move.id));
      const size = sizes.get(node.id);
      const viewport = viewportSize(viewportRef.current);
      if (viewport.w <= 0 || viewport.h <= 0) {
        ackAskArrival(arrival.key);
        continue;
      }
      const rect = {
        x: node.x,
        y: node.y,
        w: size?.w ?? node.width,
        h: size?.h ?? node.height,
      };
      const record = recordsRef.current.get(arrival.key);
      recordsRef.current.delete(arrival.key);
      const current = live.get();
      const moved = record !== undefined && !sameView(current, record.view);
      if (moved) {
        setAnswerReadyNodeId(rectInsideArea(rect, current, viewport, visibleInsets) ? null : node.id);
      } else {
        setAnswerReadyNodeId(null);
        const next = reveal(current, rect, viewport, visibleInsets);
        if (next !== current) setView(next);
      }
      ackAskArrival(arrival.key);
    }
  }, [version, doc, canvasId, sizes, live, viewportRef, reload, markMoving, visibleInsets, setView]);

  useReadyHintDismiss({
    nodeId: answerReadyNodeId,
    clear: setAnswerReadyNodeId,
    doc,
    sizes,
    displayView,
    viewportRef,
    visibleInsets,
  });

  const target = useMemo(() => askTargetTitle(doc, selected, learningId), [doc, selected, learningId]);

  const context = useMemo<AskContextView>(() => {
    if (quote !== null) return { kind: "quote", quote: quote.text };
    if (askAll || target.title === null) return { kind: "all" };
    return { kind: "node", title: target.title };
  }, [quote, askAll, target]);

  const onClearContext = useCallback((): void => {
    if (quote !== null) {
      setQuote(null);
      return;
    }
    setAskAll(true);
  }, [quote]);

  const onSend = useCallback(
    (question: string, quoteText: string | null): void => {
      let nodeId: string | null = null;
      if (quoteText !== null && quote !== null) {
        nodeId = quote.nodeId;
      } else if (!askAll) {
        const candidate = target.nodeId;
        if (candidate !== null && doc.nodes.some((node) => node.id === candidate)) nodeId = candidate;
      }
      const key = startAsk({
        canvasId,
        doc,
        nodeId,
        question,
        ...(quoteText === null ? {} : { quote: quoteText }),
        canLink: () => linkRef.current,
      });
      if (key !== null) {
        const entry = getAskEntry(key);
        const viewport = viewportSize(viewportRef.current);
        if (entry !== undefined && viewport.w > 0 && viewport.h > 0) {
          const current = live.get();
          const next = reveal(
            current,
            { x: entry.x, y: entry.y, w: entry.width, h: entry.height },
            viewport,
            visibleInsets,
          );
          if (next !== current) setView(next);
          recordsRef.current.set(key, { view: next });
        } else {
          recordsRef.current.set(key, { view: live.get() });
        }
      }
      const lessonId = learningCardIdForAsk(doc, nodeId);
      if (lessonId !== null) recordLearned(lessonId);
      setQuote(null);
    },
    [askAll, canvasId, doc, live, quote, recordLearned, setView, target.nodeId, viewportRef, visibleInsets],
  );

  const onFindText = useCallback(
    (text: string): void => {
      let nodeId: string | null = null;
      if (quote !== null) {
        nodeId = quote.nodeId;
      } else if (!askAll) {
        const candidate = target.nodeId;
        if (candidate !== null && doc.nodes.some((node) => node.id === candidate)) nodeId = candidate;
      }
      onFind(text, nodeId);
    },
    [askAll, doc, onFind, quote, target.nodeId],
  );

  const onAskQuote = useCallback(
    (text: string, nodeId: string): void => {
      const clipped = [...text].slice(0, 600).join("");
      setQuote({ text: clipped, nodeId });
      setAskAll(false);
      setSelected(nodeId);
      setFocusRequest((value) => value + 1);
    },
    [setSelected],
  );

  const onGoAnswerReady = useCallback((): void => {
    if (answerReadyNodeId === null) return;
    const node = doc.nodes.find((entry) => entry.id === answerReadyNodeId);
    setAnswerReadyNodeId(null);
    if (node === undefined) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w <= 0 || viewport.h <= 0) return;
    const size = sizes.get(node.id);
    const rect = {
      x: node.x,
      y: node.y,
      w: size?.w ?? node.width,
      h: size?.h ?? node.height,
    };
    setView(reveal(live.get(), rect, viewport, visibleInsets));
  }, [answerReadyNodeId, doc, sizes, viewportRef, setView, live, visibleInsets]);

  return {
    context,
    focusRequest,
    answerSkeletons,
    answerReadyNodeId,
    onClearContext,
    onSend,
    onFind: onFindText,
    onAskQuote,
    onRetryAnswer: retryAsk,
    onDismissAnswer: dismissAsk,
    onGoAnswerReady,
  };
}
