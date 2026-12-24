import { useEffect, useRef, useState, type JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import { parseCardTries } from "@shared/canvas-ask.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import { sendGrade, useGradeState } from "../../core/canvas/grade-store.js";
import { Markdown } from "./content.js";

function autoGrow(area: HTMLTextAreaElement | null): void {
  if (area === null) return;
  area.style.height = "auto";
  area.style.height = `${area.scrollHeight}px`;
}

export function CanvasThinkAnswer({
  canvasId,
  node,
  onRevealBlock,
  onLearn,
}: {
  canvasId: string;
  node: CanvasDocNode;
  onRevealBlock?: ((nodeId: string) => void) | undefined;
  onLearn?: ((nodeId: string) => void) | undefined;
}): JSX.Element {
  const teachOn = useCanvasPlugin("teach");
  const state = useGradeState(canvasId, node.id);
  const tries = parseCardTries(node.xuegen.tries);
  const latestTry = tries[tries.length - 1] ?? null;
  const result = state.result ?? latestTry;
  const [expanded, setExpanded] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const gradeRef = useRef<HTMLDivElement | null>(null);
  const lastHeightRef = useRef<number | null>(null);
  const frameCancelRef = useRef<(() => void) | null>(null);
  const revealRef = useRef(onRevealBlock);
  const right = result?.verdict === "right";
  const showInput = right ? rightOpen : expanded;

  useEffect(() => {
    revealRef.current = onRevealBlock;
  }, [onRevealBlock]);

  useEffect(() => {
    const element = gradeRef.current;
    if (element === null) return;
    const heightOf = (): number => element.offsetHeight || element.getBoundingClientRect().height;
    lastHeightRef.current = heightOf();
    if (typeof ResizeObserver === "undefined") return;
    const scheduleReveal = (): void => {
      if (frameCancelRef.current !== null) return;
      const run = (): void => {
        frameCancelRef.current = null;
        revealRef.current?.(node.id);
      };
      if (typeof requestAnimationFrame === "function") {
        const frame = requestAnimationFrame(run);
        frameCancelRef.current = () => cancelAnimationFrame(frame);
        return;
      }
      const timer = setTimeout(run, 0);
      frameCancelRef.current = () => clearTimeout(timer);
    };
    const observer = new ResizeObserver(() => {
      const height = heightOf();
      const previous = lastHeightRef.current;
      lastHeightRef.current = height;
      if (previous === null || height <= previous) return;
      scheduleReveal();
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (frameCancelRef.current !== null) {
        frameCancelRef.current();
        frameCancelRef.current = null;
      }
    };
  }, [node.id]);

  useEffect(() => {
    if (!showInput) return;
    areaRef.current?.focus();
    autoGrow(areaRef.current);
  }, [showInput]);

  const open = (clear: boolean): void => {
    if (clear) setDraft("");
    if (right) setRightOpen(true);
    else setExpanded(true);
  };

  const close = (): void => {
    setExpanded(false);
    setRightOpen(false);
  };

  const submit = (): void => {
    if (draft.trim() === "" || state.pending) return;
    setExpanded(true);
    setRightOpen(false);
    onLearn?.(node.id);
    sendGrade({ canvasId, nodeId: node.id, answer: draft });
  };

  return (
    <div className="bear-grade" ref={gradeRef}>
      {result !== null && (
        <div className="bear-grade-result" data-verdict={result.verdict}>
          <span className="bear-grade-verdict">{canvasStrings.thinkVerdict[result.verdict]}</span>
          <div className="bear-grade-text">
            <Markdown markdown={result.text} />
          </div>
        </div>
      )}
      {teachOn && (showInput ? (
        <>
          <textarea
            ref={areaRef}
            className="bear-textarea bear-grade-input"
            rows={1}
            maxLength={1000}
            placeholder={canvasStrings.thinkAnswerPlaceholder}
            value={draft}
            disabled={state.pending}
            onChange={(event) => {
              setDraft(event.target.value);
              autoGrow(event.currentTarget);
            }}
          />
          <div className="bear-grade-acts">
            <button
              type="button"
              className="bear-btn bear-btn-primary"
              disabled={state.pending || draft.trim() === ""}
              onClick={submit}
            >
              {state.pending && <span className="bear-spin" aria-hidden="true" />}
              {canvasStrings.thinkCheck}
            </button>
            <button
              type="button"
              className="bear-btn bear-btn-ghost"
              disabled={state.pending}
              onClick={close}
            >
              {canvasStrings.thinkCollapse}
            </button>
          </div>
        </>
      ) : (
        <div className="bear-grade-acts">
          <button
            type="button"
            className="bear-btn bear-btn-secondary"
            onClick={() => open(right)}
          >
            {right ? canvasStrings.thinkAnswerAgain : canvasStrings.thinkWriteAnswer}
          </button>
        </div>
      ))}
      {state.error !== null && (
        <p className="bear-grade-error" role="status">
          {state.error}
        </p>
      )}
    </div>
  );
}
