import { clip } from "@shared/clip.js";
import { CANVAS_LIMIT, CANVAS_NOTE_MAX } from "@shared/lesson-canvas.js";
import type {
  CanvasColor,
  CanvasLink,
  CanvasNote,
  CanvasPoint,
  CanvasState,
  NoteShape,
} from "@shared/lesson-canvas.js";

export type CanvasAction =
  | { type: "move"; id: string; to: CanvasPoint }
  | { type: "color"; id: string; color: CanvasColor | null }
  | { type: "add-note"; note: CanvasNote; at: CanvasPoint | null }
  | { type: "edit-note"; id: string; text: string }
  | { type: "shape"; id: string; shape: NoteShape }
  | { type: "remove"; id: string }
  | { type: "link"; link: CanvasLink }
  | { type: "link-color"; id: string; color: CanvasColor | null }
  | { type: "link-label"; id: string; label: string }
  | { type: "unlink"; id: string }
  | { type: "unpin"; id: string };

const LABEL_MAX = 80;

function rounded(point: CanvasPoint): CanvasPoint {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

function omitKey<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [entryKey, value] of Object.entries(record)) {
    if (entryKey === key) continue;
    out[entryKey] = value;
  }
  return out;
}

function collectDescendants(notes: readonly CanvasNote[], rootId: string): Set<string> {
  const removed = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const note of notes) {
      if (removed.has(note.id)) continue;
      if (note.parent !== null && removed.has(note.parent)) {
        removed.add(note.id);
        changed = true;
      }
    }
  }
  return removed;
}

function removeEntries<T>(record: Readonly<Record<string, T>>, ids: ReadonlySet<string>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [key, value] of Object.entries(record)) {
    if (ids.has(key)) continue;
    out[key] = value;
  }
  return out;
}

function removeNote(state: CanvasState, id: string): CanvasState {
  if (!state.notes.some((note) => note.id === id)) return state;
  const removed = collectDescendants(state.notes, id);
  const notes = state.notes.filter((note) => !removed.has(note.id));
  const positions = removeEntries(state.positions, removed);
  const colors = removeEntries(state.colors, removed);
  const links = state.links.filter((link) => !removed.has(link.from) && !removed.has(link.to));
  return { ...state, notes, positions, colors, links };
}

export function canvasReduce(state: CanvasState, action: CanvasAction): CanvasState {
  switch (action.type) {
    case "move":
      return {
        ...state,
        positions: { ...state.positions, [action.id]: rounded(action.to) },
      };
    case "unpin": {
      if (!Object.hasOwn(state.positions, action.id)) return state;
      return { ...state, positions: omitKey(state.positions, action.id) };
    }
    case "color": {
      if (action.color === null) {
        if (!Object.hasOwn(state.colors, action.id)) return state;
        return { ...state, colors: omitKey(state.colors, action.id) };
      }
      return { ...state, colors: { ...state.colors, [action.id]: action.color } };
    }
    case "add-note": {
      if (state.notes.length >= CANVAS_LIMIT) return state;
      const notes = [...state.notes, action.note];
      if (action.at === null) return { ...state, notes };
      return {
        ...state,
        notes,
        positions: { ...state.positions, [action.note.id]: rounded(action.at) },
      };
    }
    case "edit-note": {
      if (!state.notes.some((note) => note.id === action.id)) return state;
      const text = clip(action.text, CANVAS_NOTE_MAX);
      return {
        ...state,
        notes: state.notes.map((note) => (note.id === action.id ? { ...note, text } : note)),
      };
    }
    case "shape": {
      if (!state.notes.some((note) => note.id === action.id)) return state;
      return {
        ...state,
        notes: state.notes.map((note) => (note.id === action.id ? { ...note, shape: action.shape } : note)),
      };
    }
    case "remove":
      return action.id.startsWith("note:") ? removeNote(state, action.id) : state;
    case "link": {
      if (action.link.from === action.link.to) return state;
      if (state.links.length >= CANVAS_LIMIT) return state;
      if (state.links.some((link) => link.from === action.link.from && link.to === action.link.to)) {
        return state;
      }
      const link = { ...action.link, label: clip(action.link.label, LABEL_MAX) };
      return { ...state, links: [...state.links, link] };
    }
    case "link-color": {
      if (!state.links.some((link) => link.id === action.id)) return state;
      return {
        ...state,
        links: state.links.map((link) => (link.id === action.id ? { ...link, color: action.color } : link)),
      };
    }
    case "link-label": {
      if (!state.links.some((link) => link.id === action.id)) return state;
      const label = clip(action.label, LABEL_MAX);
      return {
        ...state,
        links: state.links.map((link) => (link.id === action.id ? { ...link, label } : link)),
      };
    }
    case "unlink":
      if (!state.links.some((link) => link.id === action.id)) return state;
      return { ...state, links: state.links.filter((link) => link.id !== action.id) };
  }
}
