/**
 * A marker on the last line of a message the interface sends for the user
 * (开课, 收课 …): `⟦xuegen:<action>⟧` or `⟦xuegen:<action>|<slug>|<course title>⟧`.
 * The transcript folds such a message into a one-line label (see message-renderer).
 */

import { strings } from "../strings.js";

export const ACTION_KINDS = [
  "open",
  "resume",
  "new-course",
  "plan",
  "verify",
  "summary",
  "cards",
  "clip",
  "ask",
  "close",
  "close-skip",
  "close-finish",
  "checkpoint",
  "continue",
  "brief",
  "undo-close",
  "accompany",
  "next-cycle",
  "domain",
  "book",
  "handoff",
  "answers",
  "ahead",
  "plan-accept",
  "draw",
  "article",
  "save-diagram",
] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

/**
 * `slug` may be null: 建课 happens before the course file exists, so there is no
 * slug yet — the marker then only carries the title (「建课 · CSAPP 第 7 章」).
 */
export function withActionMarker(
  text: string,
  action: ActionKind,
  course?: { slug: string | null; title: string },
): string {
  const tail = course ? `|${course.slug ?? ""}|${course.title.replace(/[|⟧\n]/g, " ")}` : "";
  return `${text}\n⟦xuegen:${action}${tail}⟧`;
}

// The slug slot may be empty (a 建课 marker): `⟦xuegen:new-course||离散数学⟧`.
const MARKER = /\n?⟦xuegen:([a-z-]+)(?:\|([^|⟧\n]*)\|([^⟧\n]+))?⟧\s*$/;

export function splitActionMarker(body: string): { action: ActionKind | null; slug: string | null; courseTitle: string | null; body: string } {
  const match = MARKER.exec(body);
  const action = match?.[1] as ActionKind | undefined;
  if (!match || !action || !(ACTION_KINDS as readonly string[]).includes(action)) {
    return { action: null, slug: null, courseTitle: null, body };
  }
  const slug = match[2] ? match[2] : null;
  return { action, slug, courseTitle: match[3] ?? null, body: body.slice(0, match.index).trimEnd() };
}

/**
 * Put a staged preface (an opening prompt or yesterday's handoff) in front of
 * the learner's own words. The two are sent as one message; the transcript
 * splits them back into a folded line and the original text.
 */
export function withPreface(preface: string, text: string): string {
  return `${preface}\n\n${text}`;
}

const PREFACE = /^([\s\S]*?\n⟦xuegen:[a-z-]+(?:\|[^|⟧\n]*\|[^⟧\n]+)?⟧)\n\n(?=\S)([\s\S]*)$/;

/** Split a message that carries a staged preface back into the preface and the rest. */
export function splitPreface(body: string): { preface: string | null; rest: string } {
  const match = PREFACE.exec(body);
  if (!match?.[1] || match[2] === undefined || splitActionMarker(match[1]).action === null) {
    return { preface: null, rest: body };
  }
  return { preface: match[1], rest: match[2] };
}

/** The folded label: 「开今天的课 · 离散数学（Epp, 5th ed）」, or just the action name. */
export function actionLabel(action: ActionKind, courseTitle: string | null): string {
  const name = strings.actions[action];
  return courseTitle ? `${name} · ${courseTitle}` : name;
}

/** A pre-marker command the UI sent before action markers existed (`/skill:<name> …`): fold it too. */
export function legacyCommandLabel(body: string): string | null {
  const match = /^\/skill:([a-z0-9-]*)/.exec(body.trimStart());
  if (!match) return null;
  return match[1] ? `${strings.actions.legacy} · ${match[1]}` : strings.actions.legacy;
}
