import { useCallback, useEffect, useLayoutEffect, useRef, type ReactElement, type RefObject } from "react";
import { strings } from "../../core/strings.js";
import { composerStrings } from "../../core/chat/composer-strings.js";
import { useFold } from "../../core/canvas/fold.js";
import { StopIcon } from "./composer-icons.js";
import { ComposerNoteLine } from "./composer-note.js";
import type { ComposerNote } from "../../core/lesson-canvas/composer-note.js";

const MAX_LINES = 8;

export function useComposerAutoGrow(
  fieldRef: RefObject<HTMLTextAreaElement | null>,
  value: string,
  expanded: boolean,
): void {
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = "auto";
    const line = parseFloat(getComputedStyle(field).lineHeight) || 22;
    const lines = Math.max(1, Math.round(field.scrollHeight / line));
    field.style.height = `${Math.min(field.scrollHeight, line * MAX_LINES)}px`;
    field.closest(".bear-ccard")?.toggleAttribute("data-multiline", lines > 1);
  }, [fieldRef, value, expanded]);
}

export function useComposerFold({
  enabled,
  resetKey,
  hasText,
  forced,
  waiting,
  fieldRef,
}: {
  enabled: boolean;
  resetKey: string | null;
  hasText: boolean;
  forced: boolean;
  waiting: boolean;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
}): {
  rootRef: RefObject<HTMLDivElement | null>;
  expanded: boolean;
  expand: () => void;
  fold: (force?: boolean) => void;
  rememberSelection: () => void;
  clearSelection: () => void;
} {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selectionRef = useRef<{ start: number; end: number } | null>(null);
  const getCanvas = useCallback((): Element | null => {
    const root = rootRef.current;
    const local = root?.closest(".bear-column")?.querySelector(".bear-canvas") ?? null;
    if (local !== null) return local;
    return root !== null && root.closest("[hidden]") === null ? document.querySelector(".bear-canvas") : null;
  }, []);
  const { expanded, focusTick, expand, fold } = useFold({
    enabled,
    resetKey,
    hasText,
    forced,
    waiting,
    fieldRef,
    rootRef,
    getCanvas,
  });
  useEffect(() => {
    if (!expanded || focusTick === 0) return;
    const field = fieldRef.current;
    if (field === null) return;
    const saved = selectionRef.current;
    if (saved === null) {
      const end = field.value.length;
      field.setSelectionRange(end, end);
      return;
    }
    const start = Math.min(saved.start, field.value.length);
    const end = Math.min(saved.end, field.value.length);
    field.setSelectionRange(start, end);
  }, [expanded, focusTick, fieldRef]);
  const rememberSelection = (): void => {
    const field = fieldRef.current;
    if (field === null) return;
    selectionRef.current = { start: field.selectionStart, end: field.selectionEnd };
  };
  const clearSelection = (): void => {
    selectionRef.current = null;
  };
  return { rootRef, expanded, expand, fold, rememberSelection, clearSelection };
}

export function ComposerFold({
  streaming,
  onExpand,
  onStop,
}: {
  streaming: boolean;
  onExpand: () => void;
  onStop: () => void;
}): ReactElement {
  return (
    <div className="bear-cpill">
      <button
        type="button"
        className="bear-fold-btn"
        data-busy={streaming ? "" : undefined}
        title={composerStrings.foldTitle}
        onClick={onExpand}
      >
        {streaming ? composerStrings.answering : composerStrings.ask}
      </button>
      {streaming && (
        <button
          type="button"
          className="bear-fold-stop"
          aria-label={strings.input.stop}
          title={strings.input.stopTitle}
          onClick={onStop}
        >
          <StopIcon />
        </button>
      )}
    </div>
  );
}

export function ComposerNoteRow({
  note,
  waiting,
  hasText,
  onFold,
}: {
  note: ComposerNote;
  waiting: boolean;
  hasText: boolean;
  onFold: () => void;
}): ReactElement {
  return (
    <div className="bear-cnote-row">
      <ComposerNoteLine note={note} />
      {!waiting && !hasText && (
        <button
          type="button"
          className="bear-fold-close"
          title={composerStrings.foldTitle}
          onClick={onFold}
        >
          {composerStrings.collapse}
        </button>
      )}
    </div>
  );
}
