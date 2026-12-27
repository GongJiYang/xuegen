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
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import { findStrings } from "../../core/canvas/find-strings.js";
import { readAskDraft, writeAskDraft } from "../../core/canvas/ask-store.js";
import { useFold } from "../../core/canvas/fold.js";
import { useTypeToExpand } from "../../core/canvas/type-to-expand.js";
import { SendIcon } from "./composer-icons.js";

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
  viewOnly = false,
}: {
  canvasId: string;
  context: AskContextView;
  onClearContext: () => void;
  onSend: (question: string, quote: string | null) => void;
  onFind: (text: string) => void;
  focusRequest: number;
  onHeight?: ((height: number) => void) | undefined;
  viewOnly?: boolean | undefined;
}): JSX.Element | null {
  const findOn = useCanvasPlugin("find");
  const [value, setValue] = useState(() => readAskDraft(canvasId));
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const selectionRef = useRef<{ start: number; end: number } | null>(null);
  const focusEndRef = useRef(false);
  const hasText = value.trim().length > 0;
  const getCanvas = useCallback((): Element | null => boxRef.current?.closest(".bear-canvas") ?? null, []);
  const { expanded, focusTick, expand, fold } = useFold({
    enabled: true,
    resetKey: canvasId,
    hasText,
    forced: false,
    waiting: false,
    fieldRef: areaRef,
    rootRef: boxRef,
    getCanvas,
  });
  useTypeToExpand({ enabled: true, expand, fieldRef: areaRef, rootRef: boxRef });
  const reportHeight = useCallback((): void => {
    if (onHeight === undefined) return;
    if (!expanded) {
      onHeight(0);
      return;
    }
    const element = boxRef.current;
    if (element === null) return;
    const height = element.offsetHeight || element.getBoundingClientRect().height;
    onHeight(height);
  }, [expanded, onHeight]);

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
  }, [reportHeight, value, expanded]);


  useEffect(() => {
    writeAskDraft(canvasId, value);
  }, [canvasId, value]);

  useLayoutEffect(() => {
    resize(areaRef.current);
  }, [value, expanded]);

  useEffect(() => {
    if (focusRequest <= 0) return;
    focusEndRef.current = true;
    expand();
  }, [focusRequest, expand]);

  useEffect(() => {
    if (!expanded || focusTick === 0) return;
    const area = areaRef.current;
    if (area === null) return;
    if (focusEndRef.current) {
      focusEndRef.current = false;
      const end = area.value.length;
      area.setSelectionRange(end, end);
      return;
    }
    const saved = selectionRef.current;
    if (saved === null) {
      const end = area.value.length;
      area.setSelectionRange(end, end);
      return;
    }
    const start = Math.min(saved.start, area.value.length);
    const end = Math.min(saved.end, area.value.length);
    area.setSelectionRange(start, end);
  }, [expanded, focusTick]);

  const rememberSelection = (): void => {
    const area = areaRef.current;
    if (area === null) return;
    selectionRef.current = { start: area.selectionStart, end: area.selectionEnd };
  };

  const submit = (): void => {
    const text = value.trim();
    if (text === "") return;
    onSend(text, context.kind === "quote" ? context.quote : null);
    setValue("");
    writeAskDraft(canvasId, "");
    selectionRef.current = null;
    fold(true);
  };

  const submitFind = (): void => {
    const text = value.trim();
    if (text === "") return;
    onFind(text);
    setValue("");
    writeAskDraft(canvasId, "");
    selectionRef.current = null;
    fold(true);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    submit();
  };

  if (viewOnly && !expanded) return null;

  const label =
    context.kind === "quote"
      ? canvasStrings.askQuote(context.quote)
      : context.kind === "node"
        ? canvasStrings.askContext(context.title)
        : canvasStrings.askAll;

  return (
    <div className="bear-card bear-canvas-ask" data-folded={!expanded ? "" : undefined} ref={boxRef}>
      {!expanded ? (
        <button
          type="button"
          className="bear-fold-btn"
          title={canvasStrings.foldTitle}
          onClick={expand}
        >
          {canvasStrings.askXuegen}
        </button>
      ) : (
        <>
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
            {!hasText && (
              <button
                type="button"
                className="bear-fold-close bear-canvas-ask-fold"
                title={canvasStrings.foldTitle}
                onClick={() => fold()}
              >
                {canvasStrings.askCollapse}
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
              onSelect={rememberSelection}
              onKeyUp={rememberSelection}
              onClick={rememberSelection}
            />
            {findOn && (
              <button
                type="button"
                className="bear-link bear-canvas-ask-find"
                title={findStrings.actionHint}
                disabled={value.trim() === ""}
                onClick={submitFind}
              >
                {findStrings.action}
              </button>
            )}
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
        </>
      )}
    </div>
  );
}
