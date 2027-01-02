import { useMemo, type JSX, type MouseEvent as ReactMouseEvent, type Ref, type RefObject } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import type { CanvasPageNode } from "../../core/canvas/page-model.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasEdgeView } from "../../core/lesson-canvas/graph.js";
import type { AiLinkInfo } from "../../core/canvas/link-view.js";
import { CanvasEdges } from "./canvas-edges.js";
import { CanvasEdgeSpotlight } from "./canvas-edge-spotlight.js";
import { CanvasPageNodeList } from "./canvas-page-node-list.js";
import { CanvasFindCards } from "./canvas-find-card.js";
import type { CanvasPageFind } from "./canvas-page-find.js";
import type { CanvasPageStackActions } from "./canvas-page-stack.js";
import type { CanvasPageTeach } from "./canvas-page-teach.js";
import type { CanvasPageAsk } from "./canvas-page-ask.js";
import type { MaterialPlaceholder } from "./canvas-material-add.js";
import type { MaterialSplitOutcome } from "./material-node.js";
import type { CanvasPageConcepts } from "./canvas-page-concepts.js";
import type { FoldBinding } from "../../core/canvas/fold-view.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";

export function CanvasPageWorld({
  worldRef,
  viewportRef,
  edges,
  pointOf,
  sizes,
  paragraphTops,
  selectedLink,
  movingIds,
  nodes,
  selectedIds,
  measure,
  onSlotClick,
  onEditNote,
  onRemoveNode,
  find,
  openMaterial,
  splitMaterial,
  placeholders,
  dismissPlaceholder,
  stackActions,
  findView,
  far,
  onExpandStack,
  canvasId,
  teach,
  ask,
  onRevealBlock,
  onLearn,
  aiLinks,
  freshEdges,
  onSelectLink,
  concepts,
  onShowConcept,
  fold,
  viewOnly = false,
}: {
  worldRef: Ref<HTMLDivElement>;
  viewportRef: RefObject<HTMLDivElement | null>;
  edges: readonly CanvasEdgeView[];
  pointOf: (id: string) => CanvasPoint | undefined;
  sizes: ReadonlyMap<string, CanvasSize>;
  paragraphTops: ReadonlyMap<string, readonly number[]>;
  selectedLink: string | null;
  movingIds: ReadonlySet<string>;
  nodes: readonly CanvasPageNode[];
  selectedIds: readonly string[];
  measure: (id: string, element: HTMLElement) => void;
  onSlotClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onEditNote: (id: string, text: string) => void;
  onRemoveNode: (id: string) => void;
  find: CanvasPageFind;
  openMaterial: (file: string) => void;
  splitMaterial: (nodeId: string) => Promise<MaterialSplitOutcome>;
  placeholders: readonly MaterialPlaceholder[];
  dismissPlaceholder: (key: string) => void;
  stackActions: CanvasPageStackActions;
  findView: { view: CanvasView; visibleInsets: CanvasInsets };
  far: boolean;
  onExpandStack: (topId: string) => void;
  canvasId: string;
  teach: CanvasPageTeach;
  ask: CanvasPageAsk;
  onRevealBlock?: ((nodeId: string) => void) | undefined;
  onLearn?: ((nodeId: string) => void) | undefined;
  aiLinks: ReadonlyMap<string, AiLinkInfo>;
  freshEdges: ReadonlySet<string>;
  onSelectLink: (linkId: string | null, originNodeId?: string | null) => void;
  concepts: CanvasPageConcepts;
  onShowConcept: (nodeId: string) => void;
  fold?: FoldBinding | undefined;
  viewOnly?: boolean | undefined;
}): JSX.Element {
  const findOn = useCanvasPlugin("find");
  const viewScale = findView.view.scale;
  const docNodes = nodes.map((entry) => entry.doc);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const visibleEdges = useMemo(
    () =>
      movingIds.size === 0
        ? edges
        : edges.filter((edge) => !movingIds.has(edge.from) && !movingIds.has(edge.to)),
    [edges, movingIds],
  );
  return (
    <div className="bear-canvas-world" ref={worldRef}>
      <CanvasEdges
        edges={visibleEdges}
        pointOf={pointOf}
        sizes={sizes}
        paragraphTops={paragraphTops}
        selectedLink={selectedLink}
        onSelectLink={viewOnly ? undefined : (linkId) => onSelectLink(linkId)}
        freshEdges={freshEdges}
        flowHits
      />
      <CanvasPageNodeList
        nodes={nodes}
        sizes={sizes}
        selectedIds={selectedSet}
        measure={measure}
        onSlotClick={onSlotClick}
        onEditNote={onEditNote}
        onRemoveNode={onRemoveNode}
        openMaterial={openMaterial}
        splitMaterial={splitMaterial}
        placeholders={placeholders}
        dismissPlaceholder={dismissPlaceholder}
        stacks={stackActions.stacks}
        movingIds={stackActions.movingIds}
        viewScale={viewScale}
        far={far}
        onExpandStack={onExpandStack}
        canvasId={canvasId}
        teachVersion={teach.teachVersion}
        sectionProgressByMaterial={teach.sectionProgressByMaterial}
        lessonMeta={teach.lessonMeta}
        skeletons={teach.skeletons}
        onTeachSection={teach.onTeachSection}
        onShowSection={teach.onShowSection}
        onNextCard={teach.onNextCard}
        onRetryTeach={teach.onRetryTeach}
        onRevealBlock={onRevealBlock}
        onLearn={onLearn}
        onDismissTeach={teach.onDismissTeach}
        answerSkeletons={ask.answerSkeletons}
        onRetryAnswer={ask.onRetryAnswer}
        onDismissAnswer={ask.onDismissAnswer}
        aiLinks={aiLinks}
        freshEdges={freshEdges}
        onSelectLink={viewOnly ? undefined : onSelectLink}
        concepts={concepts}
        onShowConcept={onShowConcept}
        fold={fold}
        viewOnly={viewOnly}
      />
      {findOn && (
        <CanvasFindCards
          canvasId={canvasId}
          docNodes={docNodes}
          view={findView.view}
          far={far}
          viewScale={viewScale}
          viewportRef={viewportRef}
          visibleInsets={findView.visibleInsets}
          onGoToNode={find.goToNode}
          onPlaceItem={find.placeSourceAt}
          onConnectFlow={find.connectFlow}
          onReveal={find.revealSettled}
          onOpenPasteUrl={find.openPasteUrl}
        />
      )}
      <CanvasEdgeSpotlight
        viewportRef={viewportRef}
        edges={visibleEdges}
        pointOf={pointOf}
        sizes={sizes}
        selectedLink={selectedLink}
        onClearPin={viewOnly ? () => undefined : () => onSelectLink(null)}
      />
    </div>
  );
}
