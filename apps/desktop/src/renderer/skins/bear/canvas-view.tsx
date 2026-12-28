import { useContext, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { ArticleContext } from "../../core/lesson-article/article-context.js";
import { useCourseSlug } from "../../core/lesson-article/course-context.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { waitingAsk } from "../../core/chat/ask.js";
import { cardNodeId } from "../../core/lesson-canvas/graph.js";
import { CanvasOutline, useOutlineOpen } from "./canvas-outline.js";
import { NavSectionContext } from "./nav-section.js";
import { useCanvasBarPublisher } from "./canvas-view-bar.js";
import { useCardArticles, visibleCards } from "./canvas-node-scope.js";
import { useCanvasState } from "../../core/lesson-canvas/use-canvas-state.js";
import { useTermToStack, type TermClick } from "../../core/lesson-canvas/use-term-to-stack.js";
import { useCanvasWarm, useLiveView } from "../../core/lesson-canvas/use-live-view.js";
import type { ThreadProps } from "../contract.js";
import { ArticleStack } from "./article-stack.js";
import { CanvasAskDock } from "./canvas-ask-dock.js";
import { CanvasComposerNote } from "./composer-note.js";
import { useCanvasComposerBox } from "./canvas-composer-box.js";
import { CanvasEndBarLayer } from "./canvas-end-layer.js";
import { useCanvasAttach } from "./canvas-view-attach.js";
import { CanvasEdges } from "./canvas-edges.js";
import { useCanvasLinkDrag, useCanvasSelection } from "./canvas-link-drag.js";
import { CanvasToolsLayer } from "./canvas-tools-layer.js";
import { useCanvasNewNote } from "./canvas-new-note.js";
import { useCanvasEndBar } from "./canvas-end-bar.js";
import { CanvasWritingSlot } from "./canvas-writing-slot.js";
import { useCanvasPointer } from "./canvas-view-drag.js";
import { useFirstCardFit } from "./canvas-view-room.js";
import { useCanvasFocus, useCanvasGo } from "./canvas-view-move.js";
import {
  useCanvasActions,
  useCanvasFlash,
  useCanvasFocusCard,
  useCanvasSizing,
  useCanvasWheel,
} from "./canvas-view-hooks.js";
import { useLessonViewMode } from "./canvas-view-mode.js";
import { useCanvasAskGo } from "./canvas-view-ask-pan.js";
import { useCanvasAskModel } from "./canvas-view-ask-model.js";
import { CanvasNodeLayer } from "./canvas-view-nodes.js";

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
  const ending = article.layout.ending;
  const { open: outlineOpen, toggle: toggleOutline, close: closeOutline } = useOutlineOpen();
  const { selected, setSelected, selectedLink, setSelectedLink } = useCanvasSelection();
  const { viewOnly, toggleView } = useLessonViewMode({
    hasCanvas,
    setSelected,
    setSelectedLink,
    closeOutline,
    elementRef: viewportRef,
    hasEnding: ending !== null,
    live,
  });
  const firstCard = article.view?.cards[0];
  const lessonKey =
    sessionId ??
    sessionKey ??
    (firstCard === undefined ? null : `${firstCard.messageId}:${firstCard.toolCallId}`);
  useEffect(() => {
    closeOutline();
  }, [lessonKey, closeOutline]);
  const composerBox = useCanvasComposerBox(viewportRef);
  const endBar = useCanvasEndBar(ending?.id ?? null, ending !== null && !viewOnly);
  const [endOverlay, setEndOverlay] = useState<HTMLDivElement | null>(null);
  const waiting = ask === null ? null : waitingAsk(ask.messages);
  useTermToStack(article, termClickRef);
  const { sizes, paragraphTops, paragraphBottoms, measure } = useCanvasSizing();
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
  const model = useCanvasAskModel({
    lessonAsks: article.asks,
    visible,
    questions,
    viewOnly,
    lessonKey,
    viewportRef,
    scale: live.committed.scale,
    state: store.state,
    sizes,
    paragraphTops,
    paragraphBottoms,
    live,
  });
  const { asks, allNodes, fold, nodes, positions, allNodesById, nodesById, drawnIds } = model;
  const cardById = useMemo(() => new Map(visible.map((card) => [cardNodeId(card.card.n), card])), [visible]);
  const pointer = useCanvasPointer({
    live, positions,
    dispatch: store.dispatch, stack: article.stack,
    selected, setSelected,
    onBlankClick: () => {
      if (ending !== null) endBar.close();
      asks.requestExpanded(null);
    },
    onEscape: asks.expanded === null ? undefined : () => {
      asks.requestExpanded(null);
      return true;
    },
    viewOnly,
  });
  useCanvasLinkDrag({
    viewportRef, live, positions, sizes, links: store.state.links, dispatch: store.dispatch, setSelectedLink,
    viewOnly,
  });

  const fitted = useFirstCardFit({ nodes, sizes, live, viewportRef });

  const maxCardN = visible[visible.length - 1]?.card.n ?? null;
  useEffect(() => {
    const previous = previousMaxCard.current;
    previousMaxCard.current = maxCardN;
    if (previous === null || maxCardN === null || maxCardN <= previous) return;
    setPendingFocus(cardNodeId(maxCardN));
  }, [maxCardN]);

  useCanvasWarm(viewportRef, hasCanvas);
  useCanvasWheel(viewportRef, live, undefined, true, viewOnly);
  useCanvasFocus({
    live, pendingFocus, setPendingFocus, focusTextarea, setFocusTextarea,
    positions, sizes, viewportRef,
  });
  useCanvasFocusCard({
    selected, nodesById, positions, sizes, live, viewportRef,
    composerTop: composerBox?.top ?? null,
    current: article.focusN, ready: fitted && hasCanvas, focus: article.focus,
  });

  const goToNode = useCanvasGo({ live, positions, sizes, viewportRef, setSelected, flashNode });
  const onGo = useCanvasAskGo({
    nodesById: allNodesById,
    drawnIds,
    requestExpanded: asks.requestExpanded,
    positions,
    sizes,
    goToNode,
  });
  const actions = useCanvasActions({
    dispatch: store.dispatch,
    expanded: asks.expanded,
    requestExpanded: asks.requestExpanded,
    setSelected,
    setFocusTextarea,
    viewOnly,
  });
  const onNewNote = useCanvasNewNote({
    live,
    positions,
    sizes,
    viewportRef,
    setSelected,
    setFocusTextarea,
  });

  const section = useContext(NavSectionContext);
  const shown = visible.length;
  const total = visible[visible.length - 1]?.card.total ?? null;
  const held =
    article.view !== null &&
    article.view.ahead === 0 &&
    (waiting !== null || (ask?.streaming === true && article.layout.ending !== null));
  useCanvasBarPublisher({
    active: hasCanvas && section === "all",
    article,
    shown,
    total,
    outlineOpen,
    toggleOutline,
    live,
    viewportRef,
    nodes,
    positions,
    sizes,
    held,
    viewOnly,
    toggleView,
  });

  if (article.view === null || article.view.current === null) return null;

  const lastCard = visible[visible.length - 1];
  const lastId = lastCard === undefined ? null : cardNodeId(lastCard.card.n);
  const writingPoint = lastId === null ? undefined : pointer.pointOf(lastId);
  const writingSize = lastId === null ? undefined : sizes.get(lastId);

  return (
    <ArticleContext.Provider value={article}>
      {ending !== null && !viewOnly && (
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
        data-view-only={viewOnly ? "" : undefined}
        data-end-bar={ending !== null && !viewOnly ? "" : undefined}
        data-asks-open={asks.expanded?.mode}
        onPointerDown={pointer.onPointerDown}
        onPointerMove={pointer.onPointerMove}
        onPointerUp={pointer.onPointerUp}
        onKeyDown={pointer.onKeyDown}
      >
        <div className="bear-canvas-world" ref={attachWorld}>
          <CanvasEdges
            edges={fold.edges} pointOf={pointer.pointOf} sizes={sizes}
            paragraphTops={paragraphTops} selectedLink={selectedLink}
          />
          <CanvasNodeLayer
            nodes={nodes}
            fold={fold}
            asks={asks}
            actions={actions}
            pointer={pointer}
            cardById={cardById}
            nodeArticles={nodeArticles}
            colors={store.state.colors}
            sizes={sizes}
            selected={selected}
            flash={flash}
            measure={measure}
            viewOnly={viewOnly}
          />
          {article.writing && writingPoint !== undefined && (
            <CanvasWritingSlot point={writingPoint} size={writingSize?.h ?? 0} cardN={(lastCard?.card.n ?? 0) + 1} />
          )}
        </div>
        <CanvasOutline
          nodes={allNodes}
          total={total}
          selected={selected}
          focusN={article.focusN}
          onGo={onGo}
          open={outlineOpen && !viewOnly}
          onToggle={toggleOutline}
          colors={store.state.colors}
          onClose={closeOutline}
        />
        <CanvasComposerNote streaming={ask?.streaming === true} waiting={waiting !== null} cardN={article.focusN ?? article.view.current.card.n} endCard={ending !== null} />
        <CanvasAskDock renderMessage={renderMessage} ending={ending !== null} endingOpen={endBar.open} composer={composerBox} />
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
          viewOnly={viewOnly}
        />
        {store.error !== null && (
          <p className="bear-canvas-error bear-card bear-card--sm" role="status">
            {store.error}
          </p>
        )}
        {article.layout.failure !== null && (
          <div className="bear-canvas-failure bear-card bear-card--sm">{renderMessage(article.layout.failure, false)}</div>
        )}
        {ending !== null && <div className="bear-canvas-end-host" ref={setEndOverlay} style={{ display: "contents" }} />}
        <ArticleStack article={article} course={course} />
      </div>
    </ArticleContext.Provider>
  );
}
