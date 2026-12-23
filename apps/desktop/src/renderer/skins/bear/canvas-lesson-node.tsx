import { memo, type JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { lessonFarSummary } from "../../core/canvas/far-view.js";
import type { LessonCardData, LessonCardMeta } from "../../core/canvas/teach-view.js";
import type { TeachSkeletonView } from "./canvas-page-teach-skeletons.js";
import { NodeFrame } from "./canvas-nodes.js";
import { Markdown } from "./content.js";

export interface LessonNodeProps {
  node: CanvasDocNode;
  data: LessonCardData;
  meta: LessonCardMeta;
  selected: boolean;
  color: CanvasColor | null;
  pendingNext: boolean;
  far?: boolean;
  farTitleLines?: number | undefined;
  farTitleSmall?: boolean | undefined;
  farSummaryLines?: number | undefined;
  onOpen: (file: string) => void;
  onNext: (materialId: string, sectionId: string) => void;
}

function LessonNodeView({
  node,
  data,
  meta,
  selected,
  color,
  pendingNext,
  far = false,
  farTitleLines,
  farTitleSmall,
  farSummaryLines,
  onOpen,
  onNext,
}: LessonNodeProps): JSX.Element {
  const card = data.card;
  const total = meta.total;
  const summary = lessonFarSummary(data.summary, card.paragraphs);
  const titleLines = farTitleLines ?? 3;
  const summaryLines = farSummaryLines ?? 3;
  return (
    <NodeFrame
      id={node.id}
      kind="card"
      color={color}
      tone={meta.tone}
      selected={selected}
      title={far ? canvasStrings.zoomCardTitle : undefined}
      head={
        <span className="bear-lesson-label">
          {canvasStrings.teachCardHead(meta.sectionTitle, card.n, total)}
        </span>
      }
    >
      <div className="bear-lesson">
        <h3 className="bear-node-title" data-title={card.title}>{card.title}</h3>
        {far && (
          <div className="bear-lesson-far">
            <div
              className="bear-lesson-far-title"
              data-title={card.title}
              data-small={farTitleSmall === true ? "" : undefined}
              style={titleLines > 0 ? { WebkitLineClamp: titleLines } : { display: "none" }}
            />
            <div
              className="bear-lesson-far-summary"
              style={summaryLines > 0 ? { WebkitLineClamp: summaryLines } : { display: "none" }}
            >
              {summary}
            </div>
          </div>
        )}
        <div className="bear-node-paras">
          {card.paragraphs.map((paragraph, index) => (
            <div className="bear-lesson-p" key={index}>
              <Markdown markdown={paragraph} />
            </div>
          ))}
        </div>
        {card.check !== undefined && (
          <div className="bear-lesson-check">
            <span className="bear-lesson-check-label">{canvasStrings.teachThink}</span>
            <div className="bear-lesson-check-q">
              <Markdown markdown={card.check} />
            </div>
          </div>
        )}
        <div className="bear-lesson-foot">
          <button
            type="button"
            className="bear-link"
            title={canvasStrings.teachOpenTitle(meta.pagesLabel)}
            disabled={meta.materialFile === null}
            onClick={() => {
              if (meta.materialFile !== null) onOpen(meta.materialFile);
            }}
          >
            {canvasStrings.teachOpenOriginal(meta.pagesLabel, meta.materialKind)}
          </button>
          <span className="bear-lesson-foot-gap" />
          {meta.isNewest && !meta.sectionDone && (
            <button
              type="button"
              className="bear-btn bear-btn-primary"
              disabled={pendingNext}
              onClick={() => onNext(meta.materialId, meta.sectionId)}
            >
              {pendingNext ? (
                <>
                  <span className="bear-spin" aria-hidden="true" />
                  {canvasStrings.teachWritingNext}
                </>
              ) : (
                canvasStrings.teachNext
              )}
            </button>
          )}
          {meta.isNewest && meta.sectionDone && (
            <span className="bear-lesson-done">{canvasStrings.teachSectionDone}</span>
          )}
        </div>
      </div>
    </NodeFrame>
  );
}

export function lessonNodePropsEqual(left: LessonNodeProps, right: LessonNodeProps): boolean {
  if (left === right) return true;
  if (left.node !== right.node) return false;
  if (left.selected !== right.selected || left.color !== right.color) return false;
  if (left.pendingNext !== right.pendingNext) return false;
  if (left.far !== right.far) return false;
  if (
    left.farTitleLines !== right.farTitleLines ||
    left.farTitleSmall !== right.farTitleSmall ||
    left.farSummaryLines !== right.farSummaryLines
  ) {
    return false;
  }
  if (left.onOpen !== right.onOpen || left.onNext !== right.onNext) return false;
  return (
    left.meta.isNewest === right.meta.isNewest &&
    left.meta.tone === right.meta.tone &&
    left.meta.sectionDone === right.meta.sectionDone &&
    left.meta.sectionTitle === right.meta.sectionTitle &&
    left.meta.total === right.meta.total &&
    left.meta.materialFile === right.meta.materialFile &&
    left.meta.pagesLabel === right.meta.pagesLabel &&
    left.meta.materialKind === right.meta.materialKind
  );
}

export const LessonNode = memo(LessonNodeView, lessonNodePropsEqual);

export function CanvasTeachSkeleton({
  skeleton,
  onRetry,
  onDismiss,
}: {
  skeleton: TeachSkeletonView;
  onRetry: () => void;
  onDismiss: () => void;
}): JSX.Element {
  return (
    <div
      className="bear-canvas-slot"
      data-teach-slot={skeleton.key}
      style={{ left: skeleton.x, top: skeleton.y, width: skeleton.width }}
    >
      <section className="bear-node bear-lesson-skeleton" data-kind="card">
        <header className="bear-node-head">
          <span className="bear-lesson-label">{skeleton.phaseText ?? skeleton.sectionTitle}</span>
        </header>
        {skeleton.error === null ? (
          <>
            <div className="bear-node-sk" />
            <div className="bear-node-sk" data-short="" />
            <div className="bear-node-sk" />
          </>
        ) : (
          <>
            <p className="bear-mat-error" role="status">
              {skeleton.error}
            </p>
            <div className="bear-lesson-skeleton-actions">
              <button type="button" className="bear-btn bear-btn-secondary" onClick={onRetry}>
                {canvasStrings.teachRetry}
              </button>
              <button type="button" className="bear-btn bear-btn-ghost" onClick={onDismiss}>
                {canvasStrings.teachDismiss}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
