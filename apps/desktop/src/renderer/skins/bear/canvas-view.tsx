import { useContext, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { ArticleContext } from "../../core/lesson-article/article-context.js";
import { useCourseSlug } from "../../core/lesson-article/course-context.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { waitingAsk } from "../../core/chat/ask.js";
import { fitWidth } from "../../core/lesson-canvas/viewport.js";
import { canvasGraph, cardNodeId } from "../../core/lesson-canvas/graph.js";
import { layoutScroll, SCROLL } from "../../core/lesson-canvas/layout-scroll.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { CanvasOutline, useOutlineOpen } from "./canvas-outline.js";
import { nodeArticleFor, useCardArticles, useStableNodes, visibleCards } from "./canvas-node-scope.js";
import { useCanvasState } from "../../core/lesson-canvas/use-canvas-state.js";
import { useTermToStack, type TermClick } from "../../core/lesson-canvas/use-term-to-stack.js";
import { useCanvasWarm, useLiveView } from "../../core/lesson-canvas/use-live-view.js";
import type { ThreadProps } from "../contract.js";
import { ArticleStack } from "./article-stack.js";
import { CanvasAskDock } from "./canvas-ask-dock.js";
import { useCanvasComposerBox } from "./canvas-composer-box.js";
import { CanvasEndContext } from "./canvas-end-context.js";
import { useCanvasAttach } from "./canvas-view-attach.js";
import { CanvasEdges } from "./canvas-edges.js";
import { useCanvasLinkDrag, useCanvasSelection } from "./canvas-link-drag.js";
import { CanvasToolsLayer } from "./canvas-tools-layer.js";
import { useCanvasNewNote } from "./canvas-new-note.js";
import { useCanvasPointer } from "./canvas-view-drag.js";
import { fitCanvas, zoomCanvas } from "./canvas-view-fit.js";
import {
  useCanvasActions,
  useCanvasFlash,
  useCanvasFocus,
  useCanvasFocusCard,
  useCanvasGo,
  useCanvasSizing,
  useCanvasWheel,
} from "./canvas-view-hooks.js";
import {
  CARD_WIDTH,
  CanvasNodeContent,
  FIT_WIDTH,
  NodeSlot,
  nodeWidth,
  parseOpenKey,
  viewportSize,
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
  const live = useLiveView({ x: 0, y: 0, scale: 1 });
  const { set: setView } = live;
  const { viewportRef, attachViewport, attachWorld } = useCanvasAttach(live);
  const composerBox = useCanvasComposerBox(viewportRef);
  const waiting = ask === null ? null : waitingAsk(ask.messages);
  useTermToStack(article, termClickRef);
  const { sizes, paragraphTops, measure } = useCanvasSizing();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const { selected, setSelected, selectedLink, setSelectedLink } = useCanvasSelection();
  const { open: outlineOpen, toggle: toggleOutline } = useOutlineOpen();
  const { flash, flashNode } = useCanvasFlash();
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const [focusTextarea, setFocusTextarea] = useState<string | null>(null);
  const fittedRef = useRef(false);
  const previousMaxCard = useRef<number | null>(null);

  const visible = useMemo(() => visibleCards(article.view), [article.view]);
  const nodeArticles = useCardArticles(article, visible);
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
  const nodes = useStableNodes(graph.nodes);
  const cardById = useMemo(() => new Map(visible.map((card) => [cardNodeId(card.card.n), card])), [visible]);
  const nodesById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const positions = useMemo(
    () => layoutScroll({ nodes, edges: graph.edges, sizes, paragraphTops, pinned: store.state.positions }),
    [nodes, graph.edges, sizes, paragraphTops, store.state.positions],
  );
  useCanvasFocusCard(selected, nodesById, article.focus);
  const pointer = useCanvasPointer({
    live, positions,
    dispatch: store.dispatch, stack: article.stack,
    selected, setSelected,
  });
  useCanvasLinkDrag({
    viewportRef, live, positions, sizes, links: store.state.links, dispatch: store.dispatch, setSelectedLink,
  });

  useEffect(() => {
    if (fittedRef.current || nodes.length === 0) return;
    if (!nodes.every((node) => sizes.has(node.id))) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w === 0 || viewport.h === 0) return;
    fittedRef.current = true;
    setView(fitWidth(FIT_WIDTH, outlineOpen ? 260 : 60, viewport));
  }, [nodes, sizes, setView, outlineOpen, viewportRef]);

  const maxCardN = visible[visible.length - 1]?.card.n ?? null;
  useEffect(() => {
    const previous = previousMaxCard.current;
    previousMaxCard.current = maxCardN;
    if (previous === null || maxCardN === null || maxCardN <= previous) return;
    setPendingFocus(cardNodeId(maxCardN));
  }, [maxCardN]);

  const hasCanvas = article.view !== null && article.view.current !== null;
  useCanvasWarm(viewportRef, hasCanvas);
  useCanvasWheel(viewportRef, live);
  useCanvasFocus({
    live,
    pendingFocus,
    setPendingFocus,
    focusTextarea,
    setFocusTextarea,
    positions,
    sizes,
    viewportRef,
  });

  const goToNode = useCanvasGo({ live, positions, sizes, viewportRef, setSelected, flashNode });
  const actions = useCanvasActions({
    dispatch: store.dispatch,
    setOpen,
    setSelected,
    setPendingFocus,
    setFocusTextarea,
  });
  const onNewNote = useCanvasNewNote({ live, positions, sizes, viewportRef, setSelected, setFocusTextarea });

  if (article.view === null || article.view.current === null) return null;

  const held =
    article.view.ahead === 0 && (waiting !== null || (ask?.streaming === true && article.layout.ending !== null));
  const lastCard = visible[visible.length - 1];
  const lastId = lastCard === undefined ? null : cardNodeId(lastCard.card.n);
  const writingPoint = lastId === null ? undefined : pointer.pointOf(lastId);
  const writingSize = lastId === null ? undefined : sizes.get(lastId);

  return (
    <ArticleContext.Provider value={article}>
      <div
        className="bear-canvas"
        ref={attachViewport}
        tabIndex={-1}
        data-panning={pointer.panning ? "" : undefined}
        onPointerDown={pointer.onPointerDown}
        onPointerMove={pointer.onPointerMove}
        onPointerUp={pointer.onPointerUp}
        onKeyDown={pointer.onKeyDown}
      >
        <div className="bear-canvas-world" ref={attachWorld}>
          <CanvasEdges
            edges={graph.edges} pointOf={pointer.pointOf} sizes={sizes}
            paragraphTops={paragraphTops} selectedLink={selectedLink}
          />
          {nodes.map((node) => {
            const point = pointer.pointOf(node.id);
            if (point === undefined) return null;
            const size = sizes.get(node.id);
            const scopedArticle = nodeArticleFor(node, nodeArticles);
            return (
              <NodeSlot
                key={node.id}
                id={node.id}
                left={point.x}
                top={point.y}
                width={nodeWidth(node)}
                hidden={size === undefined}
                flash={flash === node.id}
                selected={selected === node.id}
                onMeasure={measure}
                onClick={actions.onSlotClick}
              >
                <CanvasNodeContent
                  article={scopedArticle}
                  node={node}
                  card={node.kind === "ask" ? cardById.get(node.cardId) : undefined}
                  selected={selected === node.id}
                  color={store.state.colors[node.id] ?? null}
                  onAsk={actions.openAsk}
                  onClose={actions.closeAsk}
                  onEditNote={actions.onEditNote}
                  onRemove={actions.onRemove}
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
          nodes={nodes}
          total={visible[visible.length - 1]?.card.total ?? null}
          selected={selected}
          focusN={article.focusN}
          onGo={goToNode}
          onGenerate={article.next}
          writing={article.writing}
          held={held}
          open={outlineOpen}
          onToggle={toggleOutline}
          colors={store.state.colors}
        />
        {waiting === null && (
          <p className="bear-canvas-askto">{canvasStrings.askTo(article.focusN ?? article.view.current.card.n)}</p>
        )}
        <CanvasAskDock renderMessage={renderMessage} ending={article.layout.ending !== null} composer={composerBox} />
        <div className="bear-canvas-tools">
          <button type="button" className="bear-btn bear-btn-primary" disabled={article.writing || held} onClick={article.next}>
            {article.writing ? canvasStrings.writing : canvasStrings.generate}
          </button>
          <span className="bear-canvas-zoom">
            <button type="button" className="bear-float-btn" aria-label={canvasStrings.zoomOut} onClick={() => zoomCanvas(live, viewportRef, 1 / 1.2)}>
              −
            </button>
            <span>{Math.round(live.committed.scale * 100)}%</span>
            <button type="button" className="bear-float-btn" aria-label={canvasStrings.zoomIn} onClick={() => zoomCanvas(live, viewportRef, 1.2)}>
              ＋
            </button>
            <button type="button" className="bear-float-btn" onClick={() => fitCanvas(live, viewportRef, nodes, positions, sizes)}>
              {canvasStrings.fitAll}
            </button>
          </span>
        </div>
        <CanvasToolsLayer
          article={article}
          selected={selected}
          setSelected={setSelected}
          selectedLink={selectedLink}
          setSelectedLink={setSelectedLink}
          onNewNote={onNewNote}
          nodesById={nodesById}
          positions={positions}
          sizes={sizes}
          state={store.state}
          dispatch={store.dispatch}
          live={live}
          viewportRef={viewportRef}
        />
        {store.error !== null && (
          <p className="bear-canvas-error bear-card bear-card--sm" role="status">
            {store.error}
          </p>
        )}
        {article.layout.failure !== null && (
          <div className="bear-canvas-failure bear-card bear-card--sm">{renderMessage(article.layout.failure, false)}</div>
        )}
        {article.layout.ending !== null && (
          <CanvasEndContext.Provider value={renderMessage}>
            <div className="bear-canvas-ending" style={composerBox === null ? undefined : { maxHeight: composerBox.top - 72 }}>{renderMessage(article.layout.ending, false)}</div>
          </CanvasEndContext.Provider>
        )}
        <ArticleStack article={article} course={course} />
      </div>
    </ArticleContext.Provider>
  );
}
