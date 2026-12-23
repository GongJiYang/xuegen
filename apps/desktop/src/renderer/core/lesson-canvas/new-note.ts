import { clip } from "@shared/clip.js";
import {
  CANVAS_QUOTE_MAX,
  type CanvasLink,
  type CanvasNote,
  type NoteShape,
} from "@shared/lesson-canvas.js";

export function nextNoteId(notes: readonly CanvasNote[]): string {
  const taken = new Set(notes.map((note) => note.id));
  let index = notes.length + 1;
  while (taken.has(`note:n${index}`)) index += 1;
  return `note:n${index}`;
}

export function makeCanvasNote(input: {
  notes: readonly CanvasNote[];
  parent: string | null;
  paragraph: number | null;
  quote: string | null;
  text?: string;
  shape?: NoteShape;
  id?: string;
  nextId?: () => string;
  makeId?: () => string;
}): CanvasNote {
  return {
    id: input.id ?? input.nextId?.() ?? input.makeId?.() ?? nextNoteId(input.notes),
    parent: input.parent,
    paragraph: input.paragraph,
    quote: input.quote === null ? null : clip(input.quote, CANVAS_QUOTE_MAX),
    text: input.text ?? "",
    shape: input.shape ?? "box",
  };
}

export function newLinkId(links: readonly CanvasLink[] = [], nextId?: () => string): string {
  if (nextId !== undefined) return nextId();
  const taken = new Set(links.map((link) => link.id));
  let index = links.length + 1;
  while (taken.has(`link:n${index}`)) index += 1;
  return `link:n${index}`;
}
