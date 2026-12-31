import { memo, useEffect, useRef, useState, type JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import type { FoldCardInfo } from "../../core/canvas/fold-view.js";
import { useFinishState } from "../../core/canvas/finish-core.js";
import { useFoldRecord } from "../../core/canvas/use-fold-record.js";
import { NodeFrame } from "./canvas-node-frame.js";
import { FoldFeedback } from "./canvas-fold-feedback.js";
import { Markdown } from "./content.js";
import { InlineMarkdown, InlineText } from "./inline-text.js";
import { recordTextForDisplay } from "../../core/canvas/fold-view.js";

export interface CanvasFoldNodeProps {
  canvasId: string;
  node: CanvasDocNode;
  info: FoldCardInfo;
  selected: boolean;
  color: CanvasColor | null;
  visible?: boolean | undefined;
  far?: boolean | undefined;
  viewOnly?: boolean | undefined;
  onToggle?: ((open: boolean) => void) | undefined;
  onRetryFold?: ((key: string) => Promise<void> | void) | undefined;
  onCheckFold?: ((key: string) => void) | undefined;
  onNotify?: ((message: string) => void) | undefined;
  onMakeCards?: ((slug: string, text: string) => void) | undefined;
  agentReady?: boolean | undefined;
}

function CanvasFoldNodeView({
  canvasId,
  node,
  info,
  selected,
  color,
  visible = true,
  far = false,
  viewOnly = false,
  onToggle,
  onRetryFold,
  onCheckFold,
  onNotify,
  onMakeCards,
  agentReady,
}: CanvasFoldNodeProps): JSX.Element {
  const courseOn = useCanvasPlugin("course");
  const finish = useFinishState(canvasId, info.lessonKey);
  const record = useFoldRecord({
    slug: info.slug,
    record: info.record,
    phase: finish.phase,
    visible: visible && !far,
  });
  const [showRecord, setShowRecord] = useState(false);
  const recordRef = useRef<HTMLDivElement | null>(null);
  const makingRef = useRef(false);
  const makingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = record.recordStatus?.pending === true;
  useEffect(() => () => {
    if (makingTimerRef.current !== null) clearTimeout(makingTimerRef.current);
  }, []);
  useEffect(() => {
    if (far || !visible || info.record === null) return;
    if (finish.phase === "none" && pending) onCheckFold?.(info.lessonKey);
  }, [far, visible, info.record, info.lessonKey, finish.phase, pending, onCheckFold]);
  useEffect(() => {
    const element = recordRef.current;
    if (element === null || !showRecord) return;
    const stop = (event: WheelEvent): void => {
      event.stopPropagation();
    };
    element.addEventListener("wheel", stop);
    return () => element.removeEventListener("wheel", stop);
  }, [showRecord]);
  const status = record.recordStatus;
  const missing = info.record === null || record.state === "missing";
  const written = !missing && status !== null && !status.pending;
  const summary = written ? status.summary : null;
  const writing =
    finish.phase === "starting" ||
    finish.phase === "writing" ||
    (!missing && status !== null && status.pending);
  const failed = finish.phase === "failed";
  const readFailed = !missing && !failed && record.state === "error";
  const feedbackReady =
    courseOn &&
    !viewOnly &&
    !far &&
    !missing &&
    status !== null &&
    written &&
    !writing &&
    !failed &&
    !readFailed &&
    finish.phase !== "undoing";
  const retryFinish = (): void => {
    void onRetryFold?.(info.lessonKey);
  };
  const toggleRecord = (): void => {
    setShowRecord((value) => !value);
  };
  const makeCards = (): void => {
    if (makingRef.current || agentReady !== true || info.cardsPrompt === null || onMakeCards === undefined) return;
    makingRef.current = true;
    if (makingTimerRef.current !== null) clearTimeout(makingTimerRef.current);
    makingTimerRef.current = setTimeout(() => {
      makingRef.current = false;
      makingTimerRef.current = null;
    }, 1000);
    onMakeCards(info.slug, info.cardsPrompt);
  };
  const canMakeCards =
    courseOn &&
    !far &&
    !viewOnly &&
    written &&
    status !== null &&
    info.cardsPrompt !== null &&
    onMakeCards !== undefined;
  return (
    <NodeFrame
      id={node.id}
      kind="fold"
      color={color}
      tone={info.tone}
      selected={selected}
      open={info.open}
      head={<span className="bear-fold-head">{info.head}</span>}
    >
      <div className="bear-fold-node">
        <h3 className="bear-node-title bear-fold-title">
          <InlineText text={info.title} />
        </h3>
        {!far && !missing && writing && (
          <p className="bear-fold-state">{canvasStrings.foldWriting}</p>
        )}
        {!far && !missing && failed && (
          <div className="bear-fold-failed">
            <p className="bear-fold-state">
              {canvasStrings.foldWriteFailed(finish.error ?? "")}
            </p>
            {courseOn && (
              <button
                type="button"
                className="bear-btn bear-btn-secondary bear-fold-retry"
                onClick={(event) => {
                  event.stopPropagation();
                  retryFinish();
                }}
              >
                {canvasStrings.foldRetry}
              </button>
            )}
          </div>
        )}
        {!far && !missing && readFailed && (
          <div className="bear-fold-failed">
            <p className="bear-fold-state">{canvasStrings.foldRecordReadFailed}</p>
            <button
              type="button"
              className="bear-btn bear-btn-secondary bear-fold-retry"
              onClick={(event) => {
                event.stopPropagation();
                record.retry();
              }}
            >
              {canvasStrings.foldRetry}
            </button>
          </div>
        )}
        {!far && !missing && written && (
          <div className="bear-fold-written">
            <p className="bear-fold-state">
              {status.verified ? canvasStrings.foldVerified : canvasStrings.foldUnverified}
            </p>
            {summary !== null && (
              <dl className="bear-fold-summary">
                <dt>{canvasStrings.foldSummaryLabels.reached}</dt>
                <dd>
                  <InlineMarkdown markdown={summary.reached} />
                </dd>
                <dt>{canvasStrings.foldSummaryLabels.left}</dt>
                <dd>
                  <InlineMarkdown markdown={summary.left} />
                </dd>
                <dt>{canvasStrings.foldSummaryLabels.next}</dt>
                <dd>
                  <InlineMarkdown markdown={summary.next} />
                </dd>
              </dl>
            )}
            {showRecord && typeof status.text === "string" && status.text !== "" && (
              <div className="bear-fold-record" ref={recordRef}>
                <Markdown markdown={recordTextForDisplay(status.text)} />
              </div>
            )}
          </div>
        )}
        {feedbackReady && status !== null && info.record !== null && (
          <FoldFeedback
            nodeId={node.id}
            slug={info.slug}
            record={info.record}
            saved={status.feedback}
            onNotify={onNotify}
          />
        )}
        {!viewOnly && (
          <div className="bear-fold-foot">
            <button
              type="button"
              className="bear-link"
              aria-expanded={info.open}
              onClick={(event) => {
                event.stopPropagation();
                onToggle?.(!info.open);
              }}
            >
              {info.open ? canvasStrings.foldCollapse : canvasStrings.foldExpand(info.cards)}
            </button>
            {written && status !== null && typeof status.text === "string" && status.text !== "" && (
              <button
                type="button"
                className="bear-link"
                aria-expanded={showRecord}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleRecord();
                }}
              >
                {showRecord ? canvasStrings.foldRecordHide : canvasStrings.foldRecordShow}
              </button>
            )}
            {canMakeCards && (
              <button
                type="button"
                className="bear-btn bear-btn-secondary bear-fold-cards"
                title={canvasStrings.foldMakeCardsHint}
                disabled={agentReady !== true}
                onClick={(event) => {
                  event.stopPropagation();
                  makeCards();
                }}
              >
                {canvasStrings.foldMakeCards}
              </button>
            )}
          </div>
        )}
      </div>
    </NodeFrame>
  );
}

export function foldNodePropsEqual(left: CanvasFoldNodeProps, right: CanvasFoldNodeProps): boolean {
  return (
    left.canvasId === right.canvasId &&
    left.node === right.node &&
    left.info === right.info &&
    left.selected === right.selected &&
    left.color === right.color &&
    left.visible === right.visible &&
    left.far === right.far &&
    left.viewOnly === right.viewOnly &&
    left.onToggle === right.onToggle &&
    left.onRetryFold === right.onRetryFold &&
    left.onCheckFold === right.onCheckFold &&
    left.onNotify === right.onNotify &&
    left.onMakeCards === right.onMakeCards &&
    left.agentReady === right.agentReady
  );
}

export const CanvasFoldNode = memo(CanvasFoldNodeView, foldNodePropsEqual);
