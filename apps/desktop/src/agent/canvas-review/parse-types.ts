import type { TeachCard } from "../../shared/canvas-teach.js";

export type TeachResult =
  | { ok: true; card: TeachCard; summary: string; lengthProblem?: string }
  | { ok: false; reason: string };
