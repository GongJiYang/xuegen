import { memo, type JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { AnswerXuegen } from "@shared/canvas-ask.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { lessonFarSummary } from "../../core/canvas/far-view.js";
import type { AiLinkInfo } from "../../core/canvas/link-view.js";
import { CanvasFarCard } from "./canvas-far-card.js";
import { NodeFrame } from "./canvas-nodes.js";
import { CardLinkBadge } from "./canvas-card-link.js";
import { Markdown } from "./content.js";
import { InlineText } from "./inline-text.js";
import { plainMath } from "@shared/math-text.js";

export interface AnswerNodeProps {
  node: CanvasDocNode;
  data: AnswerXuegen;
  selected: boolean;
  color: CanvasColor | null;
  far?: boolean | undefined;
  farTitleLines?: number | undefined;
  farTitleSmall?: boolean | undefined;
  farSummaryLines?: number | undefined;
  link?: AiLinkInfo | undefined;
  linkFresh?: boolean | undefined;
  onSelectLink?: ((linkId: string, nodeId: string) => void) | undefined;
}

function AnswerNodeView({
  node,
  data,
  selected,
  color,
  far = false,
  farTitleLines,
  farTitleSmall,
  farSummaryLines,
  link,
  linkFresh,
  onSelectLink,
}: AnswerNodeProps): JSX.Element {
  const titleLines = farTitleLines ?? 3;
  const summaryLines = farSummaryLines ?? 3;
  const summary = lessonFarSummary(data.summary, data.answer.paragraphs);
  return (
    <NodeFrame
      id={node.id}
      kind="answer"
      color={color}
      selected={selected}
      title={far ? canvasStrings.zoomCardTitle : undefined}
      head={
        <>
          <span className="bear-node-dot" aria-hidden="true" />
          <span>{canvasStrings.answerHead}</span>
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
      <div className="bear-answer">
        {far && (
          <CanvasFarCard
            title={data.answer.title}
            summary={summary}
            titleLines={titleLines}
            titleSmall={farTitleSmall}
            summaryLines={summaryLines}
            mark={canvasStrings.answerFarMark}
          />
        )}
        {data.answer.quote !== undefined && (
          <p className="bear-answer-quote" title={plainMath(data.answer.quote)}>{`“${data.answer.quote}”`}</p>
        )}
        <p className="bear-answer-question" title={plainMath(data.answer.question)}>
          <InlineText text={data.answer.question} />
        </p>
        <h3 className="bear-answer-title">
          <InlineText text={data.answer.title} />
        </h3>
        <div className="bear-answer-paras">
          {data.answer.paragraphs.map((paragraph, index) => (
            <div className="bear-lesson-p bear-answer-p" key={index}>
              <Markdown markdown={paragraph} />
            </div>
          ))}
        </div>
      </div>
    </NodeFrame>
  );
}

export function answerNodePropsEqual(left: AnswerNodeProps, right: AnswerNodeProps): boolean {
  if (left === right) return true;
  if (left.node !== right.node) return false;
  if (left.selected !== right.selected || left.color !== right.color) return false;
  if (left.far !== right.far) return false;
  if (left.link !== right.link || left.linkFresh !== right.linkFresh) return false;
  if (left.onSelectLink !== right.onSelectLink) return false;
  return (
    left.farTitleLines === right.farTitleLines &&
    left.farTitleSmall === right.farTitleSmall &&
    left.farSummaryLines === right.farSummaryLines
  );
}

export const AnswerNode = memo(AnswerNodeView, answerNodePropsEqual);

export interface AnswerSkeletonView {
  key: string;
  x: number;
  y: number;
  width: number;
  error: string | null;
}

export function CanvasAnswerSkeleton({
  skeleton,
  onRetry,
  onDismiss,
}: {
  skeleton: AnswerSkeletonView;
  onRetry: () => void;
  onDismiss: () => void;
}): JSX.Element {
  return (
    <div
      className="bear-canvas-slot bear-answer-slot"
      data-answer-slot={skeleton.key}
      style={{ left: skeleton.x, top: skeleton.y, width: skeleton.width }}
    >
      <section className="bear-node bear-answer-skeleton" data-kind="answer">
        <header className="bear-node-head">
          <span className="bear-node-dot" aria-hidden="true" />
          <span>{canvasStrings.answerHead}</span>
        </header>
        {skeleton.error === null ? (
          <div className="bear-answer-skel">
            <span className="bear-spin" aria-hidden="true" />
            <span>{canvasStrings.askAsking}</span>
          </div>
        ) : (
          <div className="bear-answer-skel-error">
            <p className="bear-mat-error" role="status">
              {skeleton.error}
            </p>
            <div className="bear-lesson-skeleton-actions">
              <button type="button" className="bear-btn bear-btn-secondary" onClick={onRetry}>
                {canvasStrings.askRetry}
              </button>
              <button type="button" className="bear-btn bear-btn-ghost" onClick={onDismiss}>
                {canvasStrings.askDismiss}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
