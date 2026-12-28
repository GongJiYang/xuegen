import { clip } from "./clip.js";

export type CanvasColor = "1" | "2" | "3" | "4" | "5" | "6";
export type NoteShape = "box" | "pill" | "sticky";

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasNote {
  id: string;
  parent: string | null;
  paragraph: number | null;
  quote: string | null;
  text: string;
  shape: NoteShape;
}

export interface CanvasLink {
  id: string;
  from: string;
  to: string;
  color: CanvasColor | null;
  label: string;
}

export interface CanvasState {
  version: 1;
  positions: Record<string, CanvasPoint>;
  colors: Record<string, CanvasColor>;
  notes: CanvasNote[];
  links: CanvasLink[];
}

export const LESSON_CANVAS_CUSTOM_TYPE = "xuegen.lesson-canvas";
export const CANVAS_COLORS: readonly CanvasColor[] = ["1", "2", "3", "4", "5", "6"];
export const CANVAS_NOTE_MAX = 2000;
export const CANVAS_QUOTE_MAX = 600;
export const CANVAS_LIMIT = 300;

const LINK_LABEL_MAX = 80;
const RECORD_KEY_LIMIT = CANVAS_LIMIT * 3;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isColor(value: unknown): value is CanvasColor {
  return typeof value === "string" && (CANVAS_COLORS as readonly string[]).includes(value);
}

function pointFrom(value: unknown): CanvasPoint | null {
  if (!isRecord(value)) return null;
  if (typeof value.x !== "number" || typeof value.y !== "number") return null;
  if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) return null;
  return { x: value.x, y: value.y };
}

function positionsFrom(value: unknown): Record<string, CanvasPoint> {
  const positions: Record<string, CanvasPoint> = {};
  if (!isRecord(value)) return positions;
  let count = 0;
  for (const [id, raw] of Object.entries(value)) {
    if (count >= RECORD_KEY_LIMIT) break;
    if (!isId(id)) continue;
    const point = pointFrom(raw);
    if (point === null) continue;
    positions[id] = point;
    count += 1;
  }
  return positions;
}

function colorsFrom(value: unknown): Record<string, CanvasColor> {
  const colors: Record<string, CanvasColor> = {};
  if (!isRecord(value)) return colors;
  let count = 0;
  for (const [id, raw] of Object.entries(value)) {
    if (count >= RECORD_KEY_LIMIT) break;
    if (!isId(id) || !isColor(raw)) continue;
    colors[id] = raw;
    count += 1;
  }
  return colors;
}

function shapeFrom(value: unknown): NoteShape {
  if (value === "pill" || value === "sticky" || value === "box") return value;
  return "box";
}

function noteFrom(value: unknown): CanvasNote | null {
  if (!isRecord(value)) return null;
  if (!isId(value.id)) return null;
  const parent = isId(value.parent) ? value.parent : null;
  const paragraph =
    typeof value.paragraph === "number" && Number.isInteger(value.paragraph) && value.paragraph >= 0
      ? value.paragraph
      : null;
  const quote = typeof value.quote === "string" ? clip(value.quote, CANVAS_QUOTE_MAX) : null;
  const text = typeof value.text === "string" ? clip(value.text, CANVAS_NOTE_MAX) : "";
  return {
    id: value.id,
    parent,
    paragraph,
    quote,
    text,
    shape: shapeFrom(value.shape),
  };
}

function notesFrom(value: unknown): CanvasNote[] {
  if (!Array.isArray(value)) return [];
  const notes: CanvasNote[] = [];
  for (const raw of value) {
    if (notes.length >= CANVAS_LIMIT) break;
    const note = noteFrom(raw);
    if (note === null) continue;
    notes.push(note);
  }
  return notes;
}

function linkFrom(value: unknown): CanvasLink | null {
  if (!isRecord(value)) return null;
  if (!isId(value.id) || !isId(value.from) || !isId(value.to)) return null;
  let color: CanvasColor | null = null;
  if (value.color !== null && value.color !== undefined) {
    if (!isColor(value.color)) return null;
    color = value.color;
  }
  const label = typeof value.label === "string" ? clip(value.label, LINK_LABEL_MAX) : "";
  return { id: value.id, from: value.from, to: value.to, color, label };
}

function linksFrom(value: unknown): CanvasLink[] {
  if (!Array.isArray(value)) return [];
  const links: CanvasLink[] = [];
  for (const raw of value) {
    if (links.length >= CANVAS_LIMIT) break;
    const link = linkFrom(raw);
    if (link === null) continue;
    links.push(link);
  }
  return links;
}

export function emptyCanvasState(): CanvasState {
  return { version: 1, positions: {}, colors: {}, notes: [], links: [] };
}

export function canvasStateFrom(value: unknown): CanvasState {
  if (!isRecord(value) || value.version !== 1) return emptyCanvasState();
  return {
    version: 1,
    positions: positionsFrom(value.positions),
    colors: colorsFrom(value.colors),
    notes: notesFrom(value.notes),
    links: linksFrom(value.links),
  };
}
