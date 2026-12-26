import type { ReactElement } from "react";
import type { ComposerProps } from "../contract.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import {
  usePublishComposerNote,
  type ComposerNote,
} from "../../core/lesson-canvas/composer-note.js";

export function CanvasComposerNote({
  streaming,
  waiting,
  cardN,
  endCard,
}: {
  streaming: boolean;
  waiting: boolean;
  cardN: number;
  endCard: boolean;
}): null {
  const hint = streaming
    ? canvasStrings.noteAnswering
    : waiting
      ? canvasStrings.noteAsk
      : canvasStrings.notePin(cardN);
  usePublishComposerNote(hint, endCard);
  return null;
}

export function ComposerNoteLine({ note }: { note: ComposerNote | null }): ReactElement | null {
  if (note === null) return null;
  return <p className="bear-cnote">{note.hint}</p>;
}

export function visibleLessonActions(
  actions: ComposerProps["lessonActions"],
  endCard: boolean,
): ComposerProps["lessonActions"] {
  if (!endCard) return actions;
  return actions.filter((action) => action.onEndCard !== true);
}
