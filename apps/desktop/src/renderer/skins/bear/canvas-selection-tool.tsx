import { useCallback, useEffect, useState, type JSX, type RefObject } from "react";
import { clip } from "@shared/clip.js";
import { CANVAS_QUOTE_MAX, type CanvasNote } from "@shared/lesson-canvas.js";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { makeCanvasNote } from "../../core/lesson-canvas/new-note.js";
import { useAskDisabled } from "../../core/lesson-canvas/ask-availability.js";

interface CardSelection {
  cardId: string;
  card: ArticleCard;
  paragraph: number;
  quote: string;
  x: number;
  y: number;
}

function textAnchor(selection: Selection): Element | null {
  const node = selection.anchorNode;
  if (node === null) return null;
  if (node instanceof Element) return node;
  return node.parentElement;
}

function readSelection(viewport: HTMLElement, article: ArticleState): CardSelection | null {
  const selection = window.getSelection();
  if (selection === null || selection.rangeCount === 0) return null;
  const raw = selection.toString().trim();
  if (raw === "") return null;
  const anchor = textAnchor(selection);
  if (anchor === null) return null;
  const para = anchor.closest<HTMLElement>(".bear-node[data-kind=\"card\"] [data-para]");
  if (para === null) return null;
  const cardElement = para.closest<HTMLElement>(".bear-node[data-kind=\"card\"]");
  const cardId = cardElement?.dataset.node ?? null;
  if (cardId === null) return null;
  const cards = article.view?.cards ?? [];
  const card = cards.find((entry) => `card:${entry.card.n}` === cardId);
  if (card === undefined) return null;
  const paragraph = Number(para.dataset.para);
  if (!Number.isInteger(paragraph)) return null;
  const range = selection.getRangeAt(0);
  const box = typeof range.getBoundingClientRect === "function" ? range.getBoundingClientRect() : null;
  const frame = viewport.getBoundingClientRect();
  return {
    cardId,
    card,
    paragraph,
    quote: clip(raw, CANVAS_QUOTE_MAX),
    x: box === null ? 0 : box.left + box.width / 2 - frame.left,
    y: box === null ? 0 : box.top - frame.top,
  };
}

export function CanvasSelectionTool({
  article,
  notes,
  viewportRef,
  dispatch,
  onNewNote,
}: {
  article: ArticleState;
  notes: readonly CanvasNote[];
  viewportRef: RefObject<HTMLDivElement | null>;
  dispatch: (action: CanvasAction) => void;
  onNewNote: (id: string) => void;
}): JSX.Element | null {
  const [selection, setSelection] = useState<CardSelection | null>(null);
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState("");
  const disabled = useAskDisabled();

  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onMouseUp = (event: MouseEvent): void => {
      const target = event.target;
      if (target instanceof Element && target.closest(".bear-canvas-float") !== null) return;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        const next = readSelection(element, article);
        setSelection(next);
        setAsking(false);
        setQuestion("");
      }, 0);
    };
    element.addEventListener("mouseup", onMouseUp);
    return () => {
      if (timer !== null) clearTimeout(timer);
      element.removeEventListener("mouseup", onMouseUp);
    };
  }, [viewportRef, article]);

  const close = useCallback((): void => {
    window.getSelection()?.removeAllRanges();
    setSelection(null);
    setAsking(false);
    setQuestion("");
  }, []);

  const open = selection !== null;
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !event.isComposing) close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  if (selection === null) return null;

  const createNote = (): void => {
    const note = makeCanvasNote({
      notes,
      parent: selection.cardId,
      paragraph: selection.paragraph,
      quote: selection.quote,
      shape: "box",
    });
    close();
    dispatch({ type: "add-note", note, at: null });
    onNewNote(note.id);
  };

  const submitAsk = (): void => {
    const trimmed = question.trim();
    if (disabled || trimmed === "") return;
    const text = `「${selection.quote}」${trimmed}`;
    close();
    article.asks.ask(selection.card, selection.paragraph, text);
  };

  return (
    <div
      className="bear-float bear-canvas-float bear-canvas-sel-tool"
      style={{ left: selection.x, top: selection.y }}
    >
      {asking ? (
        <input
          className="bear-input bear-input--sm bear-canvas-sel-ask"
          aria-label={canvasStrings.selAsk}
          placeholder={canvasStrings.selAskPlaceholder}
          autoFocus
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              close();
              return;
            }
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submitAsk();
          }}
        />
      ) : (
        <>
          <button type="button" className="bear-float-btn" onClick={createNote}>
            {canvasStrings.selNote}
          </button>
          <button
            type="button"
            className="bear-float-btn"
            disabled={disabled}
            onClick={() => setAsking(true)}
          >
            {canvasStrings.selAsk}
          </button>
        </>
      )}
    </div>
  );
}
