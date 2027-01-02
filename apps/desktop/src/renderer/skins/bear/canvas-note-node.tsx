import {
  useEffect,
  useMemo,
  useRef,
  type FocusEvent as ReactFocusEvent,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import type { CanvasColor, CanvasNote } from "@shared/lesson-canvas.js";
import { hastToReact } from "../../core/content/hast-react.js";
import { parseNote } from "../../core/content/note-markdown.js";
import { typesetHast } from "../../core/content/typeset.js";
import { stopNoteEdit, useNoteEditing } from "../../core/canvas/note-edit-store.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { sealSteps } from "../../core/canvas/undo-store.js";
import { canvasStrings as lessonCanvasStrings } from "../../core/lesson-canvas/strings.js";
import { NodeFrame } from "./canvas-node-frame.js";

export function PageNoteNode({
  note,
  selected,
  onText,
  onRemove,
  color = null,
  label,
  far = false,
  viewOnly = false,
  hidden = false,
  canvasId,
}: {
  note: CanvasNote;
  selected: boolean;
  onText: (text: string) => void;
  onRemove: () => void;
  color?: CanvasColor | null;
  label?: string;
  far?: boolean;
  viewOnly?: boolean | undefined;
  hidden?: boolean | undefined;
  canvasId?: string | undefined;
}): JSX.Element {
  const editing = useNoteEditing(note.id) && !viewOnly;
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const parsed = useMemo(() => {
    const result = parseNote(note.text, note.shape === "pill");
    return {
      tree: typesetHast(result.tree, { glue: "bear-glue", number: "bear-num" }),
      plain: result.plain,
    };
  }, [note.text, note.shape]);
  const content = useMemo(() => hastToReact(parsed.tree), [parsed.tree]);
  const empty = note.text.trim() === "" || (note.shape === "pill" && parsed.plain.trim() === "");
  const emptyText = viewOnly ? lessonCanvasStrings.emptyNote : canvasStrings.noteEmptyHint;
  const title = far ? canvasStrings.zoomCardTitle : note.shape === "pill" ? note.text : undefined;

  useEffect(() => {
    if (!editing) return;
    const area = areaRef.current;
    if (area === null) return;
    area.focus({ preventScroll: true });
    if (hidden || document.activeElement !== area) return;
    area.setSelectionRange(area.value.length, area.value.length);
  }, [editing, hidden]);

  useEffect(() => {
    if (!editing) return;
    const area = areaRef.current;
    return () => {
      if (area?.isConnected === true) return;
      if (canvasId !== undefined) sealSteps(canvasId);
      stopNoteEdit(note.id);
    };
  }, [editing, canvasId, note.id]);

  const handleBlur = (event: ReactFocusEvent<HTMLTextAreaElement>): void => {
    if (document.activeElement === event.currentTarget) return;
    stopNoteEdit(note.id);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const commit = event.key === "Escape" || (event.key === "Enter" && (event.metaKey || event.ctrlKey));
    if (!commit) return;
    event.preventDefault();
    event.stopPropagation();
    const root = event.currentTarget.closest<HTMLElement>(".bear-canvas");
    if (root !== null) root.focus({ preventScroll: true });
    else event.currentTarget.blur();
  };

  const removeButton = viewOnly ? null : (
    <button
      type="button"
      className="bear-node-x"
      aria-label={canvasStrings.remove}
      onClick={onRemove}
    >
      ×
    </button>
  );

  return (
    <NodeFrame
      id={note.id}
      kind="note"
      color={color}
      shape={note.shape}
      selected={selected}
      title={title}
      dragAll={note.shape === "pill"}
      head={
        note.shape === "pill" ? (
          removeButton
        ) : (
          <>
            <span className="bear-node-dot" aria-hidden="true" />
            <span>{label ?? (note.parent !== null ? canvasStrings.note : lessonCanvasStrings.node)}</span>
            {removeButton}
          </>
        )
      }
    >
      {note.quote !== null && note.quote !== "" && (
        <blockquote className="bear-node-quote">{note.quote}</blockquote>
      )}
      {far && (
        <div className="bear-note-far">
          <span className="bear-note-far-text">{empty ? emptyText : parsed.plain}</span>
        </div>
      )}
      {editing ? (
        <textarea
          ref={areaRef}
          className="bear-node-text"
          placeholder={canvasStrings.notePlaceholder}
          rows={1}
          wrap={note.shape === "pill" ? "off" : undefined}
          value={note.text}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          onChange={(event) => onText(event.target.value)}
        />
      ) : (
        <div
          className="bear-note-md"
          data-drag=""
          tabIndex={0}
          title={note.shape === "pill" && !far ? note.text : undefined}
        >
          {empty ? <span className="bear-note-empty">{emptyText}</span> : content}
        </div>
      )}
    </NodeFrame>
  );
}
