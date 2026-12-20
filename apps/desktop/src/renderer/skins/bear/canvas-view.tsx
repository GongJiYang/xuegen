import { useContext, useEffect, useMemo, useRef, useState, type JSX, type MouseEvent as ReactMouseEvent } from "react";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import { ArticleContext } from "../../core/lesson-article/article-context.js";
import { useCourseSlug } from "../../core/lesson-article/course-context.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { fitAll, fitWidth, zoomAt, type CanvasRect } from "../../core/lesson-canvas/viewport.js";
import { canvasGraph, cardNodeId } from "../../core/lesson-canvas/graph.js";
import { layoutScroll, SCROLL } from "../../core/lesson-canvas/layout-scroll.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { CanvasOutline, useOutlineOpen } from "./canvas-outline.js";
import { useCanvasState } from "../../core/lesson-canvas/use-canvas-state.js";
import { useTermToStack, type TermClick } from "../../core/lesson-canvas/use-term-to-stack.js";
import { useCanvasViewport } from "../../core/lesson-canvas/use-view-animation.js";
import type { ThreadProps } from "../contract.js";
import { ArticleStack } from "./article-stack.js";
import { useCanvasPointer } from "./canvas-view-drag.js";
import { useCanvasFlash, useCanvasFocus, useCanvasFocusCard, useCanvasGo, useCanvasSizing, useCanvasWheel } from "./canvas-view-hooks.js";
import {
  CARD_WIDTH,
  CanvasNodeContent,
  FIT_WIDTH,
  NodeSlot,
  drawEdges,
  nodeWidth,
  parseOpenKey,
  viewportSize,
  viewTransform,
} from "./canvas-view-parts.js";

export function CanvasView({
  article,
  renderMessage,
  termClickRef,
}: {
  article: ArticleState;
  renderMessage: ThreadProps["renderMessage"];
  termClickRef?: { current: TermClick | null };
}): JSX.Element | null {
  const ask = useContext(AskContext);
  const course = useCourseSlug();
  const sessionKey = ask?.messages[0]?.id ?? null;
  const sessionId = ask?.sessionId ?? null;
  const store = useCanvasState(sessionKey, true, sessionId);
  const { view, setView, animateTo } = useCanvasViewport({ x: 0, y: 0, scale: 1 });
  const viewportRef = useRef<HTMLDivElement | null>(null);
  useTermToStack(article, termClickRef);
  const { sizes, paragraphTops, measure } = useCanvasSizing();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const { open: outlineOpen, toggle: toggleOutline } = useOutlineOpen();
  const { flash, flashNode } = useCanvasFlash();
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const [focusTextarea, setFocusTextarea] = useState<string | null>(null);
  const fittedRef = useRef(false);
  const previousMaxCard = useRef<number | null>(null);

  const visible = useMemo(() => {
    const current = article.view?.current ?? null;
    if (article.view === null || current === null) return [];
    return article.view.cards.filter((card) => card.card.n <= current.card.n);
  }, [article.view]);
  const visibleN = useMemo(() => new Set(visible.map((card) => card.card.n)), [visible]);
  const questions = useMemo(
    () => article.layout.notes.filter((note) => visibleN.has(note.cardN)),
    [article.layout.notes, visibleN],
  );
  const openList = useMemo(() => {
    const out: { n: number; paragraph: number }[] = [];
    for (const key of open) {
      const entry = parseOpenKey(key);
      if (entry !== null) out.push(entry);
    }
    return out;
  }, [open]);
  const graph = useMemo(
    () =>
      canvasGraph({
        cards: visible,
        asksOf: (card) => article.asks.notesOf(card),
        questions,
        state: store.state,
        root: null,
        open: openList,
      }),
    [visible, questions, article.asks, store.state, openList],
  );
  const cardById = useMemo(() => new Map(visible.map((card) => [cardNodeId(card.card.n), card])), [visible]);
  const nodesById = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes]);
  const positions = useMemo(
    () => layoutScroll({ nodes: graph.nodes, edges: graph.edges, sizes, paragraphTops, pinned: store.state.positions }),
    [graph.nodes, graph.edges, sizes, paragraphTops, store.state.positions],
  );
  useCanvasFocusCard(selected, nodesById, article.focus);
  const pointer = useCanvasPointer({
    view,
    setView,
    positions,
    dispatch: store.dispatch,
    stack: article.stack,
    selected,
    setSelected,
  });

  useEffect(() => {
    if (fittedRef.current || graph.nodes.length === 0) return;
    if (!graph.nodes.every((node) => sizes.has(node.id))) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w === 0 || viewport.h === 0) return;
    fittedRef.current = true;
    setView(fitWidth(FIT_WIDTH, outlineOpen ? 260 : 60, viewport));
  }, [graph.nodes, sizes, setView, outlineOpen]);

  const maxCardN = visible[visible.length - 1]?.card.n ?? null;
  useEffect(() => {
    const previous = previousMaxCard.current;
    previousMaxCard.current = maxCardN;
    if (previous === null || maxCardN === null || maxCardN <= previous) return;
    setPendingFocus(cardNodeId(maxCardN));
  }, [maxCardN]);

  useCanvasWheel(viewportRef, view, setView);
  useCanvasFocus({
    view,
    animateTo,
    pendingFocus,
    setPendingFocus,
    focusTextarea,
    setFocusTextarea,
    positions,
    sizes,
    viewportRef,
  });

  const goToNode = useCanvasGo({ view, animateTo, positions, sizes, viewportRef, setSelected, flashNode });

  if (article.view === null || article.view.current === null) return null;

  const openAsk = (card: ArticleCard, paragraph: number): void => {
    const key = `${card.card.n}:${paragraph}`;
    setOpen((previous) => {
      if (previous.has(key)) return previous;
      const next = new Set(previous);
      next.add(key);
      return next;
    });
    const id = `ask:${card.card.n}:${paragraph}`;
    setSelected(id);
    setPendingFocus(id);
    setFocusTextarea(id);
  };

  const closeAsk = (cardN: number, paragraph: number): void => {
    const key = `${cardN}:${paragraph}`;
    setOpen((previous) => {
      if (!previous.has(key)) return previous;
      const next = new Set(previous);
      next.delete(key);
      return next;
    });
    if (selected === `ask:${cardN}:${paragraph}`) setSelected(null);
  };

  const onSlotClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest("button, a, input, textarea, select") !== null) return;
    const slot = target.closest<HTMLElement>("[data-node-slot]");
    if (slot?.dataset.nodeSlot !== undefined) setSelected(slot.dataset.nodeSlot);
  };

  const zoomBy = (factor: number): void => {
    const viewport = viewportSize(viewportRef.current);
    animateTo(zoomAt(view, factor, { x: viewport.w / 2, y: viewport.h / 2 }));
  };

  const fitEverything = (): void => {
    const viewport = viewportSize(viewportRef.current);
    const rects: CanvasRect[] = [];
    for (const node of graph.nodes) {
      const point = positions.get(node.id);
      const size = sizes.get(node.id);
      if (point === undefined || size === undefined) continue;
      rects.push({ x: point.x, y: point.y, w: size.w, h: size.h });
    }
    animateTo(fitAll(rects, viewport));
  };

  const lastCard = visible[visible.length - 1];
  const lastId = lastCard === undefined ? null : cardNodeId(lastCard.card.n);
  const writingPoint = lastId === null ? undefined : pointer.pointOf(lastId);
  const writingSize = lastId === null ? undefined : sizes.get(lastId);

  return (
    <ArticleContext.Provider value={article}>
      <div
        className="bear-canvas"
        ref={viewportRef}
        tabIndex={-1}
        data-panning={pointer.panning ? "" : undefined}
        style={{
          backgroundSize: `${24 * view.scale}px ${24 * view.scale}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }}
        onPointerDown={pointer.onPointerDown}
        onPointerMove={pointer.onPointerMove}
        onPointerUp={pointer.onPointerUp}
        onKeyDown={pointer.onKeyDown}
      >
        <div className="bear-canvas-world" style={{ transform: viewTransform(view) }}>
          <svg className="bear-canvas-edges" aria-hidden="true">
            {drawEdges(graph.edges, pointer.pointOf, sizes, paragraphTops)}
          </svg>
          {graph.nodes.map((node) => {
            const point = pointer.pointOf(node.id);
            if (point === undefined) return null;
            const size = sizes.get(node.id);
            return (
              <NodeSlot
                key={node.id}
                id={node.id}
                left={point.x}
                top={point.y}
                width={nodeWidth(node)}
                hidden={size === undefined}
                flash={flash === node.id}
                onMeasure={measure}
                onClick={onSlotClick}
              >
                <CanvasNodeContent
                  article={article}
                  node={node}
                  card={node.kind === "ask" ? cardById.get(node.cardId) : undefined}
                  selected={selected === node.id}
                  color={store.state.colors[node.id] ?? null}
                  onAsk={openAsk}
                  onClose={closeAsk}
                  onEditNote={(id, text) => store.dispatch({ type: "edit-note", id, text })}
                  onRemove={(id) => store.dispatch({ type: "remove", id })}
                />
              </NodeSlot>
            );
          })}
          {article.writing && writingPoint !== undefined && (
            <div
              className="bear-canvas-slot"
              style={{
                left: writingPoint.x,
                top: writingPoint.y + (writingSize?.h ?? 0) + SCROLL.gapY,
                width: CARD_WIDTH,
              }}
            >
              <section className="bear-node" data-kind="card" data-writing="">
                <header className="bear-node-head">
                  {articleStrings.cardLabel((lastCard?.card.n ?? 0) + 1)}
                  <span className="bear-spin" aria-hidden="true" />
                  {canvasStrings.writing}
                </header>
                <div className="bear-node-sk" />
                <div className="bear-node-sk" />
                <div className="bear-node-sk" data-short="" />
              </section>
            </div>
          )}
        </div>
        <CanvasOutline
          nodes={graph.nodes}
          total={visible[visible.length - 1]?.card.total ?? null}
          selected={selected}
          focusN={article.focusN}
          onGo={goToNode}
          onGenerate={article.next}
          writing={article.writing}
          open={outlineOpen}
          onToggle={toggleOutline}
          colors={store.state.colors}
        />
        <p className="bear-canvas-askto">{canvasStrings.askTo(article.focusN ?? article.view.current.card.n)}</p>
        <div className="bear-canvas-tools">
          <button type="button" className="bear-btn-primary" disabled={article.writing} onClick={article.next}>
            {article.writing ? canvasStrings.writing : canvasStrings.generate}
          </button>
          <span className="bear-canvas-zoom">
            <button type="button" aria-label={canvasStrings.zoomOut} onClick={() => zoomBy(1 / 1.2)}>
              −
            </button>
            <span>{Math.round(view.scale * 100)}%</span>
            <button type="button" aria-label={canvasStrings.zoomIn} onClick={() => zoomBy(1.2)}>
              ＋
            </button>
            <button type="button" onClick={fitEverything}>
              {canvasStrings.fitAll}
            </button>
          </span>
        </div>
        {store.error !== null && (
          <p className="bear-canvas-error" role="status">
            {store.error}
          </p>
        )}
        {article.layout.failure !== null && (
          <div className="bear-canvas-failure">{renderMessage(article.layout.failure, false)}</div>
        )}
        {article.layout.ending !== null && (
          <div className="bear-canvas-ending">{renderMessage(article.layout.ending, false)}</div>
        )}
        <ArticleStack article={article} course={course} />
      </div>
    </ArticleContext.Provider>
  );
}
