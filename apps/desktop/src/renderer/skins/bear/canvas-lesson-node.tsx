import { memo, type JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import { lessonFarSummary } from "../../core/canvas/far-view.js";
import type { AiLinkInfo } from "../../core/canvas/link-view.js";
import type { LessonCardData, LessonCardMeta } from "../../core/canvas/teach-view.js";
import type { TeachSkeletonView } from "./canvas-page-teach-skeletons.js";
import { CanvasFarCard } from "./canvas-far-card.js";
import { CanvasThinkAnswer } from "./canvas-think-answer.js";
import { NodeFrame } from "./canvas-nodes.js";
import { CardLinkBadge } from "./canvas-card-link.js";
import { Markdown } from "./content.js";
import { InlineText } from "./inline-text.js";
import { plainMath } from "@shared/math-text.js";
import {
  LessonReviewBadge,
  LessonReviewDoubt,
  useLessonReview,
} from "./canvas-lesson-review.js";

export interface LessonNodeProps {
  canvasId: string;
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
  onRevealBlock?: ((nodeId: string) => void) | undefined;
  onLearn?: ((nodeId: string) => void) | undefined;
  link?: AiLinkInfo | undefined;
  linkFresh?: boolean | undefined;
  onSelectLink?: ((linkId: string, nodeId: string) => void) | undefined;
}

function LessonNodeView({
  canvasId,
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
  onRevealBlock,
  onLearn,
  link,
  linkFresh,
  onSelectLink,
}: LessonNodeProps): JSX.Element {
  const teachOn = useCanvasPlugin("teach");
  const card = data.card;
  const total = meta.total;
  const lessonHead =
    meta.lessonId === null
      ? null
      : meta.lessonLabel !== null && meta.lessonLabel !== ""
        ? `${meta.lessonId} · ${meta.lessonLabel}`
        : meta.lessonId;
  const headTitle = lessonHead ?? meta.sectionTitle;
  const topicLabel = meta.lessonLabel ?? meta.sectionTitle;
  const lessonNext = meta.lessonNextTarget !== null;
  const showNext =
    teachOn && meta.isNewest && (!meta.sectionDone || lessonNext) && !meta.lessonDone;
  const showSectionDone =
    meta.isNewest && meta.sectionDone && !meta.lessonDone && (!lessonNext || !teachOn);
  const summary = lessonFarSummary(data.summary, card.paragraphs);
  const reviewUi = useLessonReview(canvasId, node.id, data.review, {
    card,
    ...(node.text === undefined ? {} : { text: node.text }),
    summary: data.summary,
    ...(data.review === undefined ? {} : { review: data.review }),
  });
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
        <>
          <span className="bear-lesson-label">
            {meta.lessonNoBook && meta.lessonId !== null ? (
              <>
                <span className="bear-lesson-label-fixed">{meta.lessonId}</span>
                <span className="bear-lesson-label-fixed">{" · "}</span>
                <span className="bear-lesson-label-topic">{topicLabel}</span>
                <span className="bear-lesson-label-fixed">
                  {` · 第 ${card.n} / ${total} 张 · ${canvasStrings.teachNoBook}`}
                </span>
              </>
            ) : (
              canvasStrings.teachCardHead(headTitle, card.n, total)
            )}
          </span>
          {link !== undefined && (
            <CardLinkBadge
              link={link}
              fresh={linkFresh}
              onSelect={() => onSelectLink?.(link.edgeId, node.id)}
            />
          )}
        </>
      }
    >
      <div className="bear-lesson">
        <h3 className="bear-node-title" data-title={plainMath(card.title)}>
          <InlineText text={card.title} />
        </h3>
        {far && (
          <CanvasFarCard
            title={card.title}
            summary={summary}
            titleLines={titleLines}
            titleSmall={farTitleSmall}
            summaryLines={summaryLines}
          />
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
            <CanvasThinkAnswer
              canvasId={canvasId}
              node={node}
              onRevealBlock={onRevealBlock}
              onLearn={onLearn}
            />
          </div>
        )}
        <div className="bear-lesson-foot">
          {meta.lessonNoBook ? (
            <span className="bear-lesson-note">{canvasStrings.teachNoBookFoot}</span>
          ) : (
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
          )}
          {!far && <LessonReviewBadge canvasId={canvasId} nodeId={node.id} ui={reviewUi} />}
          <span className="bear-lesson-foot-gap" />
          {showNext && (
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
          {meta.isNewest && meta.lessonDone && (
            <span className="bear-lesson-done">
              {canvasStrings.teachLessonDoneMissing(meta.lessonId ?? "", meta.lessonMissing)}
            </span>
          )}
          {showSectionDone && (
            <span className="bear-lesson-done">{canvasStrings.teachSectionDone}</span>
          )}
        </div>
        {!far && <LessonReviewDoubt canvasId={canvasId} nodeId={node.id} ui={reviewUi} />}
      </div>
    </NodeFrame>
  );
}

export function lessonNodePropsEqual(left: LessonNodeProps, right: LessonNodeProps): boolean {
  if (left === right) return true;
  if (left.canvasId !== right.canvasId) return false;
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
  if (left.onRevealBlock !== right.onRevealBlock) return false;
  if (left.onLearn !== right.onLearn) return false;
  if (left.link !== right.link || left.linkFresh !== right.linkFresh) return false;
  if (left.onSelectLink !== right.onSelectLink) return false;
  return (
    left.meta.isNewest === right.meta.isNewest &&
    left.meta.tone === right.meta.tone &&
    left.meta.sectionDone === right.meta.sectionDone &&
    left.meta.sectionTitle === right.meta.sectionTitle &&
    left.meta.total === right.meta.total &&
    left.meta.materialFile === right.meta.materialFile &&
    left.meta.pagesLabel === right.meta.pagesLabel &&
    left.meta.materialKind === right.meta.materialKind &&
    left.meta.lessonKey === right.meta.lessonKey &&
    left.meta.lessonId === right.meta.lessonId &&
    left.meta.lessonLabel === right.meta.lessonLabel &&
    left.meta.lessonLast === right.meta.lessonLast &&
    left.meta.lessonDone === right.meta.lessonDone &&
    left.meta.lessonNoBook === right.meta.lessonNoBook &&
    left.meta.lessonMissing.join("\u0000") === right.meta.lessonMissing.join("\u0000") &&
    ((left.meta.lessonNextTarget === null && right.meta.lessonNextTarget === null) ||
      (left.meta.lessonNextTarget !== null &&
        right.meta.lessonNextTarget !== null &&
        left.meta.lessonNextTarget.material === right.meta.lessonNextTarget.material &&
        left.meta.lessonNextTarget.section === right.meta.lessonNextTarget.section))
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
