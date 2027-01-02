import { useCallback, useState, type JSX } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CourseLessonSessions } from "@shared/protocol.js";
import { learningRefOf } from "../../core/board/current-lesson.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import { randomEdgeId } from "../../core/canvas/doc-view.js";
import { toggleViewMode, useViewMode, useViewModeShortcut } from "../../core/canvas/view-mode.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import type { SessionGroup } from "../../core/board/session-list.js";
import { useCanvasPageConcepts } from "./canvas-page-concepts.js";
import { useCanvasWarm } from "../../core/lesson-canvas/use-live-view.js";
import { CanvasPageWorld } from "./canvas-page-world.js";
import { CanvasPageOverlays } from "./canvas-page-overlays.js";
import { CanvasPageMulti } from "./canvas-page-multi.js";
import { CanvasPageBoxSelect } from "./canvas-page-box-select.js";
import { useCanvasPageCardClicks } from "./canvas-page-clicks.js";
import { useCanvasPageEditingReset } from "./canvas-page-focus.js";
import { useCanvasPageAskWiring } from "./canvas-page-ask-wiring.js";
import { useCanvasPageAnswerBlock } from "./canvas-page-answer-block.js";
import { useCanvasPageCanvasSetup } from "./canvas-page-canvas-setup.js";
import { CANVAS_PAGE_SCALE_MIN } from "../../core/lesson-canvas/viewport.js";
import { useCanvasLinkDrag } from "./canvas-link-drag.js";
import { useCanvasWheel } from "./canvas-view-hooks.js";
import { useCanvasCourseLineOffset } from "./canvas-page-course-line-offset.js";
import { CanvasCourseLine } from "./canvas-course-line.js";
import { useCanvasPageWidthRoom } from "./canvas-page-study-offset.js";
import { useCanvasPageStudy } from "./canvas-page-study.js";


export function CanvasPageCanvas({
  canvasId,
  doc,
  store,
  autoFocusTitle,
  onTitleFocusHandled,
  rename,
  fitAllRequest,
  sessionGroups,
  onOpenSession,
  courseFiles,
  courseLessonSessions,
  onStudyCourse,
  agentReady,
  onMakeCards,
  hideTitle = false,
  onCanvasChanged,
}: {
  canvasId: string;
  doc: CanvasDoc;
  store: CanvasDocStore;
  autoFocusTitle: boolean;
  onTitleFocusHandled: () => void;
  rename: (id: string, title: string) => Promise<boolean>;
  fitAllRequest?: { id: string; nonce: number } | null | undefined;
  sessionGroups?: readonly SessionGroup[] | undefined;
  onOpenSession?: ((file: string) => void) | undefined;
  courseFiles?: Readonly<Record<string, string>> | undefined;
  courseLessonSessions?: Readonly<Record<string, CourseLessonSessions>> | undefined;
  onStudyCourse?: ((courseSlug: string, lessonId: string) => void) | undefined;
  agentReady?: boolean | undefined;
  onMakeCards?: ((slug: string, text: string) => void) | undefined;
  hideTitle?: boolean | undefined;
  onCanvasChanged?: (() => void) | undefined;
}): JSX.Element {
  const viewOnly = useViewMode("page");
  useCanvasPageEditingReset(canvasId, viewOnly);
  const courseOn = useCanvasPlugin("course");
  const lineEnabled = courseOn && doc.xuegen.subject !== null && !viewOnly;
  const [hasCourseLine, setHasCourseLine] = useState(lineEnabled);
  const learningRef = learningRefOf(doc.xuegen.learning, doc.xuegen.lessons);
  const toggleView = useCallback((): void => toggleViewMode("page"), []);
  const setup = useCanvasPageCanvasSetup({
    canvasId,
    doc,
    store,
    rename,
    fitAllRequest,
    viewOnly,
    onStudyCourse,
    agentReady,
    onMakeCards,
    onCanvasChanged,
  });
  const {
    live, displayView, viewportRef, attachViewport, attachWorld, setView,
    far, sizes, paragraphTops, measure,
    selected, selectedIds, setSelected, selectedLink, setSelectedLink,
    toast, showToast, clearToast,
    setAskBoxHeight,
    visibleInsets, nodes, edges, links, state, positions, reload,
    zoomBy, resetZoom, fitAllNodes, material, learning, teach, lesson, finish,
    title, dispatch, moveNodes, removeNode, onNewNote, saveTitle, stackActions,
    fold, revealNode,
  } = setup;
  useCanvasCourseLineOffset({ viewportRef, hasCourseLine, live });
  useCanvasPageWidthRoom({ viewportRef, live });
  useViewModeShortcut("page", true, viewportRef);

  const { ask, createNoteFromQuote, pointer, onSlotClick, onFocus, onEditNote, expandStackTop, linkView, find } =
    useCanvasPageAskWiring({
      canvasId,
      doc,
      sizes,
      live,
      viewportRef,
      setView,
      reload,
      selected,
      selectedIds,
      setSelected,
      setSelectedLink,
      learningId: learning.learningId,
      recordLearned: learning.recordLearned,
      displayView,
      visibleInsets,
      store,
      showToast,
      clearToast,
      positions,
      dispatch,
      moveNodes,
      stackActions,
      material,
      revealNode,
      viewOnly,
    });
  const concepts = useCanvasPageConcepts({ doc, apply: store.apply, selected, sessionGroups, onOpenSession });
  useCanvasWarm(viewportRef, true);
  useCanvasWheel(viewportRef, live, CANVAS_PAGE_SCALE_MIN, false, viewOnly);
  useCanvasLinkDrag({
    viewportRef,
    live,
    positions,
    sizes,
    links,
    dispatch,
    setSelectedLink: linkView.selectLink,
    nextLinkId: randomEdgeId,
    autoSelectLink: false,
    viewOnly,
  });
  const { focusCard } = useCanvasPageCardClicks({
    doc,
    sizes,
    live,
    viewportRef,
    far,
    notes: state.notes,
    dispatch,
    onNewNote,
    viewOnly,
  });

  const revealAnswerBlock = useCanvasPageAnswerBlock({
    doc,
    sizes,
    far,
    live,
    viewportRef,
    visibleInsets,
  });
  const studyPanel = useCanvasPageStudy({
    canvasId, doc, courseOn, viewOnly, focusLessonCard: revealNode, revealAnswerBlock,
  });

  return (
    <>
      <CanvasCourseLine
        subject={doc.xuegen.subject}
        canvasId={canvasId}
        doc={doc}
        learning={learningRef}
        lessons={doc.xuegen.lessons ?? null}
        courseFiles={courseFiles}
        courseLessonSessions={courseLessonSessions}
        onStudyCourse={onStudyCourse}
        agentReady={agentReady}
        onPresentChange={setHasCourseLine}
        lessonState={lesson.state}
        startingLesson={lesson.starting}
        onStartLesson={lesson.onStudyLesson}
        onStopLesson={lesson.onStopLesson}
        finishState={finish.state}
        onFinish={finish.onFinish}
        onAssign={finish.onAssign}
        onSkip={finish.onSkip}
        onRetry={finish.onRetry}
        onUndo={finish.onUndo}
      />
    <div
      className="bear-canvas"
      data-canvas-mode="page"
      data-course-line={hasCourseLine ? "" : undefined}
      data-view-only={viewOnly ? "" : undefined}
      data-far={far ? "" : undefined}
      data-far-tiny={far && displayView.scale <= 0.2 ? "" : undefined}
      ref={attachViewport}
      tabIndex={-1}
      data-drop={material.dragActive ? "" : undefined}
      onPointerDown={pointer.onPointerDown}
      onPointerMove={pointer.onPointerMove}
      onPointerUp={pointer.onPointerUp}
      onPointerCancel={pointer.onPointerCancel}
      onLostPointerCapture={pointer.onLostPointerCapture}
      onKeyDown={pointer.onKeyDown}
      onFocus={onFocus}
      onDragOver={material.onDragOver}
      onDragLeave={material.onDragLeave}
      onDrop={material.onDrop}
    >
      <CanvasPageWorld
        worldRef={attachWorld}
        viewportRef={viewportRef}
        edges={edges}
        pointOf={pointer.pointOf}
        sizes={sizes}
        paragraphTops={paragraphTops}
        selectedLink={selectedLink}
        movingIds={stackActions.movingIds}
        nodes={nodes}
        selectedIds={selectedIds}
        measure={measure}
        onSlotClick={onSlotClick}
        onEditNote={onEditNote}
        onRemoveNode={removeNode}
        find={find}
        openMaterial={material.openMaterial}
        splitMaterial={material.splitMaterial}
        placeholders={material.placeholders}
        dismissPlaceholder={material.dismissPlaceholder}
        stackActions={stackActions}
        findView={{ view: displayView, visibleInsets }}
        far={far}
        onExpandStack={expandStackTop}
        canvasId={canvasId}
        teach={teach}
        ask={ask}
        onRevealBlock={revealAnswerBlock}
        onLearn={learning.recordLearned}
        aiLinks={linkView.aiLinks}
        freshEdges={linkView.freshEdges}
        onSelectLink={linkView.selectLink}
        concepts={concepts}
        onShowConcept={find.goToNode}
        fold={fold}
        viewOnly={viewOnly}
      />
      <CanvasPageMulti canvasId={canvasId} doc={doc} store={store} setup={setup} viewOnly={viewOnly} />
      <CanvasPageBoxSelect canvasId={canvasId} setup={setup} viewOnly={viewOnly} />
      <CanvasPageOverlays
        canvasId={canvasId}
        doc={doc}
        viewportRef={viewportRef}
        selected={selected}
        setSelected={setSelected}
        selectedLink={selectedLink}
        setSelectedLink={linkView.selectLink}
        positions={positions}
        sizes={sizes}
        view={displayView}
        settledView={live.committed}
        state={state}
        dispatch={dispatch}
        onRemoveNode={removeNode}
        onFocusCard={focusCard}
        linkOrigin={linkView.linkOrigin}
        linkBadge={linkView.linkBadge}
        onRemoveLink={linkView.removeLink}
        onRevealLinkNode={linkView.revealLinkNode}
        visibleInsets={visibleInsets}
        store={store}
        toast={toast}
        clearToast={clearToast}
        teach={teach}
        ask={ask}
        back={learning.back}
        onBack={learning.onBack}
        onDismissBack={learning.onDismissBack}
        showAsk={nodes.length > 0}
        createNoteFromQuote={createNoteFromQuote}
        setAskBoxHeight={setAskBoxHeight}
        related={concepts.related}
        onGoRelated={find.goToNode}
        material={material}
        stackActions={stackActions}
        find={find}
        title={title}
        autoFocusTitle={autoFocusTitle}
        onTitleFocusHandled={onTitleFocusHandled}
        saveTitle={saveTitle}
        zoomBy={zoomBy}
        resetZoom={resetZoom}
        fitAllNodes={fitAllNodes}
        empty={nodes.length === 0 && material.placeholders.length === 0}
        far={far}
        viewOnly={viewOnly}
        onToggleView={toggleView}
        hideTitle={hideTitle}
      />
    </div>
    {studyPanel}
    </>
  );
}
