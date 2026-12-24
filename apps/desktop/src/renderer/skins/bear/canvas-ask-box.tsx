import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { canvasStrings } from "../../core/canvas/strings.js";
import { findStrings } from "../../core/canvas/find-strings.js";
import { readAskDraft, writeAskDraft } from "../../core/canvas/ask-store.js";
import type { RelatedConcept } from "../../core/canvas/concept-view.js";
import { CanvasRelatedMenu } from "./canvas-related-menu.js";
import { SendIcon } from "./composer.js";

export type AskContextView =
  | { kind: "node"; title: string }
  | { kind: "all" }
  | { kind: "quote"; quote: string };

const MAX_LINES = 5;

function resize(area: HTMLTextAreaElement | null): void {
  if (area === null) return;
  area.style.height = "auto";
  const line = parseFloat(getComputedStyle(area).lineHeight) || 22;
  const max = line * MAX_LINES;
  area.style.height = `${Math.min(area.scrollHeight, max)}px`;
  area.style.overflowY = area.scrollHeight > max ? "auto" : "hidden";
}

export function CanvasAskBox({
  canvasId,
  context,
  onClearContext,
  onSend,
  onFind,
  focusRequest,
  onHeight,
  related = [],
  onGoRelated,
}: {
  canvasId: string;
  context: AskContextView;
  onClearContext: () => void;
  onSend: (question: string, quote: string | null) => void;
  onFind: (text: string) => void;
  focusRequest: number;
  onHeight?: ((height: number) => void) | undefined;
  related?: readonly RelatedConcept[] | undefined;
  onGoRelated?: ((nodeId: string) => void) | undefined;
}): JSX.Element {
  const [value, setValue] = useState(() => readAskDraft(canvasId));
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const reportHeight = useCallback((): void => {
    const element = boxRef.current;
    if (element === null || onHeight === undefined) return;
    const height = element.offsetHeight || element.getBoundingClientRect().height;
    onHeight(height);
  }, [onHeight]);

  useLayoutEffect(() => {
    reportHeight();
    const element = boxRef.current;
    if (element === null || onHeight === undefined || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reportHeight);
    observer.observe(element);
    return () => observer.disconnect();
  }, [onHeight, reportHeight]);

  useLayoutEffect(() => {
    reportHeight();
  }, [reportHeight, value]);


  useEffect(() => {
    writeAskDraft(canvasId, value);
  }, [canvasId, value]);

  useLayoutEffect(() => {
    resize(areaRef.current);
  }, [value]);

  useEffect(() => {
    if (focusRequest <= 0) return;
    const area = areaRef.current;
    if (area === null) return;
    area.focus();
    const end = area.value.length;
    area.setSelectionRange(end, end);
  }, [focusRequest]);

  const submit = (): void => {
    const text = value.trim();
    if (text === "") return;
    onSend(text, context.kind === "quote" ? context.quote : null);
    setValue("");
    writeAskDraft(canvasId, "");
  };

  const submitFind = (): void => {
    const text = value.trim();
    if (text === "") return;
    onFind(text);
    setValue("");
    writeAskDraft(canvasId, "");
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    submit();
  };

  const label =
    context.kind === "quote"
      ? canvasStrings.askQuote(context.quote)
      : context.kind === "node"
        ? canvasStrings.askContext(context.title)
        : canvasStrings.askAll;

  return (
    <div className="bear-card bear-canvas-ask" ref={boxRef}>
      <div className="bear-canvas-ask-ctx">
        <span className="bear-canvas-ask-ctx-text" title={label}>
          {label}
        </span>
        {context.kind !== "all" && (
          <button
            type="button"
            className="bear-float-btn bear-canvas-ask-x"
            aria-label={context.kind === "quote" ? canvasStrings.askDropQuote : canvasStrings.askDropContext}
            onClick={onClearContext}
          >
            ×
          </button>
        )}
      </div>
      <div className="bear-canvas-ask-row">
        <textarea
          ref={areaRef}
          className="bear-textarea bear-canvas-ask-input"
          rows={1}
          value={value}
          placeholder={canvasStrings.askPlaceholder}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {related.length > 0 && onGoRelated !== undefined && (
          <CanvasRelatedMenu items={related} onGo={onGoRelated} />
        )}
        <button
          type="button"
          className="bear-link bear-canvas-ask-find"
          title={findStrings.actionHint}
          disabled={value.trim() === ""}
          onClick={submitFind}
        >
          {findStrings.action}
        </button>
        <button
          type="button"
          className="bear-csend bear-btn bear-btn-icon bear-btn-primary bear-btn--md"
          aria-label={canvasStrings.askSend}
          disabled={value.trim() === ""}
          onClick={submit}
        >
          <SendIcon />
        </button>
      </div>
    </div>
  );
}
