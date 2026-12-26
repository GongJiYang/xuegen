import { useContext, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { ArticleContext } from "../../core/lesson-article/article-context.js";
import { useCourseSlug } from "../../core/lesson-article/course-context.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { waitingAsk } from "../../core/chat/ask.js";
import { canvasGraph, cardNodeId } from "../../core/lesson-canvas/graph.js";
import { layoutScroll } from "../../core/lesson-canvas/layout-scroll.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { CanvasOutline } from "./canvas-outline.js";
import { nodeArticleFor, useCardArticles, useStableNodes, visibleCards } from "./canvas-node-scope.js";
import { useCanvasState } from "../../core/lesson-canvas/use-canvas-state.js";
import { useTermToStack, type TermClick } from "../../core/lesson-canvas/use-term-to-stack.js";
import { useCanvasWarm, useLiveView } from "../../core/lesson-canvas/use-live-view.js";
import type { ThreadProps } from "../contract.js";
import { ArticleStack } from "./article-stack.js";
import { CanvasAskDock } from "./canvas-ask-dock.js";
import { CanvasComposerNote } from "./composer-note.js";
import { useCanvasComposerBox } from "./canvas-composer-box.js";
import { CanvasEndBarLayer, CanvasEndWideLayer } from "./canvas-end-layer.js";
import { useCanvasAttach } from "./canvas-view-attach.js";
import { CanvasEdges } from "./canvas-edges.js";
import { useCanvasLinkDrag, useCanvasSelection } from "./canvas-link-drag.js";
import { CanvasToolsLayer } from "./canvas-tools-layer.js";
import { useCanvasNewNote } from "./canvas-new-note.js";
import { useCanvasEndBar } from "./canvas-end-bar.js";
import { CanvasWritingSlot } from "./canvas-writing-slot.js";
import { useCanvasPointer } from "./canvas-view-drag.js";
import { fitCanvas, zoomCanvas } from "./canvas-view-fit.js";
import { useCanvasOutlineRoom, useFirstCardFit } from "./canvas-view-room.js";
import { useCanvasFocus, useCanvasGo } from "./canvas-view-move.js";
import {
  useCanvasActions,
  useCanvasFlash,
  useCanvasFocusCard,
  useCanvasSizing,
  useCanvasWheel,
} from "./canvas-view-hooks.js";
import { CanvasNodeContent, NodeSlot, nodeWidth, parseOpenKey } from "./canvas-view-parts.js";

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
  const { viewportRef, attachViewport, attachWorld } = useCanvasAttach(live);
  const hasCanvas = article.view !== null && article.view.current !== null;
  const { room, outlineOpen, toggleOutline, closeOutline } = useCanvasOutlineRoom(viewportRef, hasCanvas);
  const composerBox = useCanvasComposerBox(viewportRef, room.narrow, room.inset, room.tight);
  const ending = article.layout.ending;
  const narrowEnding = room.narrow && ending !== null;
  const endBar = useCanvasEndBar(ending?.id ?? null, narrowEnding);
  const [endOverlay, setEndOverlay] = useState<HTMLDivElement | null>(null);
  const waiting = ask === null ? null : waitingAsk(ask.messages);
  useTermToStack(article, termClickRef);
  const { sizes, paragraphTops, measure } = useCanvasSizing();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const { selected, setSelected, selectedLink, setSelectedLink } = useCanvasSelection();
  const { flash, flashNode } = useCanvasFlash();
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const [focusTextarea, setFocusTextarea] = useState<string | null>(null);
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
  const pointer = useCanvasPointer({
    live, positions,
    dispatch: store.dispatch, stack: article.stack,
    selected, setSelected,
    onBlankClick: narrowEnding ? endBar.close : undefined,
  });
  useCanvasLinkDrag({
    viewportRef, live, positions, sizes, links: store.state.links, dispatch: store.dispatch, setSelectedLink,
  });

  const fitted = useFirstCardFit({ nodes, sizes, live, viewportRef, room });

  const maxCardN = visible[visible.length - 1]?.card.n ?? null;
  useEffect(() => {
    const previous = previousMaxCard.current;
    previousMaxCard.current = maxCardN;
    if (previous === null || maxCardN === null || maxCardN <= previous) return;
    setPendingFocus(cardNodeId(maxCardN));
  }, [maxCardN]);

  useCanvasWarm(viewportRef, hasCanvas);
  useCanvasWheel(viewportRef, live, undefined, true);
  useCanvasFocus({
    live, pendingFocus, setPendingFocus, focusTextarea, setFocusTextarea,
    positions, sizes, viewportRef, inset: room.inset,
  });
  useCanvasFocusCard({
    selected, nodesById, positions, sizes, live, viewportRef,
    inset: room.inset, composerTop: composerBox?.top ?? null,
    current: article.focusN, ready: fitted && hasCanvas, focus: article.focus,
  });

  const goToNode = useCanvasGo({ live, positions, sizes, viewportRef, setSelected, flashNode, inset: room.inset });
  const actions = useCanvasActions({
    dispatch: store.dispatch,
    setOpen,
    setSelected,
    setPendingFocus,
    setFocusTextarea,
  });
  const onNewNote = useCanvasNewNote({
    live,
    positions,
    sizes,
    viewportRef,
    setSelected,
    setFocusTextarea,
    inset: room.inset,
  });

  if (article.view === null || article.view.current === null) return null;

  const held =
    article.view.ahead === 0 && (waiting !== null || (ask?.streaming === true && article.layout.ending !== null));
  const lastCard = visible[visible.length - 1];
  const lastId = lastCard === undefined ? null : cardNodeId(lastCard.card.n);
  const writingPoint = lastId === null ? undefined : pointer.pointOf(lastId);
  const writingSize = lastId === null ? undefined : sizes.get(lastId);

  return (
    <ArticleContext.Provider value={article}>
      {narrowEnding && ending !== null && (
        <CanvasEndBarLayer
          ending={ending}
          renderMessage={renderMessage}
          open={endBar.open}
          setOpen={endBar.setOpen}
          overlay={endOverlay}
          composerTop={composerBox?.top ?? null}
        />
      )}
      <div
        className="bear-canvas"
        ref={attachViewport}
        tabIndex={-1}
        data-narrow={room.narrow ? "" : undefined}
        data-end-bar={narrowEnding ? "" : undefined}
        data-outline-tight={room.tight ? "" : undefined}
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
            <CanvasWritingSlot point={writingPoint} size={writingSize?.h ?? 0} cardN={(lastCard?.card.n ?? 0) + 1} />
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
          narrow={room.narrow}
          onClose={closeOutline}
        />
        <CanvasComposerNote streaming={ask?.streaming === true} waiting={waiting !== null} cardN={article.focusN ?? article.view.current.card.n} endCard={ending !== null} />
        <CanvasAskDock renderMessage={renderMessage} ending={ending !== null} endingOpen={endBar.open} composer={composerBox} />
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
            <button type="button" className="bear-float-btn" onClick={() => fitCanvas(live, viewportRef, nodes, positions, sizes, room.inset)}>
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
        {narrowEnding && <div className="bear-canvas-end-host" ref={setEndOverlay} style={{ display: "contents" }} />}
        {!narrowEnding && ending !== null && (
          <CanvasEndWideLayer
            ending={ending}
            renderMessage={renderMessage}
            composerTop={composerBox?.top ?? null}
            waiting={waiting !== null}
          />
        )}
        <ArticleStack article={article} course={course} />
      </div>
    </ArticleContext.Provider>
  );
}
