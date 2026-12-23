import { useEffect, useRef, useState, type JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import { parseCardTries } from "@shared/canvas-ask.js";
import { canvasStrings } from "../../core/canvas/strings.js";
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
}: {
  canvasId: string;
  node: CanvasDocNode;
  onRevealBlock?: ((nodeId: string) => void) | undefined;
}): JSX.Element {
  const state = useGradeState(canvasId, node.id);
  const tries = parseCardTries(node.xuegen.tries);
  const latestTry = tries[tries.length - 1] ?? null;
  const result = state.result ?? latestTry;
  const [expanded, setExpanded] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const right = result?.verdict === "right";
  const showInput = right ? rightOpen : expanded;
  const previousShowInputRef = useRef(showInput);
  const resultKey = result === null ? "" : `${result.verdict}\u0000${result.text}`;
  const previousResultRef = useRef(resultKey);

  useEffect(() => {
    if (previousShowInputRef.current === showInput) return;
    previousShowInputRef.current = showInput;
    if (showInput) onRevealBlock?.(node.id);
  }, [showInput, node.id, onRevealBlock]);

  useEffect(() => {
    if (previousResultRef.current === resultKey) return;
    previousResultRef.current = resultKey;
    onRevealBlock?.(node.id);
  }, [resultKey, node.id, onRevealBlock]);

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
    sendGrade({ canvasId, nodeId: node.id, answer: draft });
  };

  return (
    <div className="bear-grade">
      {result !== null && (
        <div className="bear-grade-result" data-verdict={result.verdict}>
          <span className="bear-grade-verdict">{canvasStrings.thinkVerdict[result.verdict]}</span>
          <div className="bear-grade-text">
            <Markdown markdown={result.text} />
          </div>
        </div>
      )}
      {showInput ? (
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
      )}
      {state.error !== null && (
        <p className="bear-grade-error" role="status">
          {state.error}
        </p>
      )}
    </div>
  );
}
