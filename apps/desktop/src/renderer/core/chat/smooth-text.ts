/**
 * Smooth reveal math for a streaming answer.
 *
 * The renderer accumulates characters at a steady rate instead of jumping to
 * each network chunk. A larger backlog reveals faster so the visible text stays
 * within roughly 1.5 seconds of what has arrived, while small updates stay at a
 * calm 50 characters per second. Pure functions only; the rAF loop lives in
 * `use-smooth-text.ts`.
 */

/** Minimum reveal rate, in UTF-16 code units per second. */
const BASE_RATE = 50;
/** Seconds of backlog the reveal may keep: a big arrival catches up within this. */
const CATCH_UP_SECONDS = 1.5;
/** Minimum reveal rate once the answer has finished, in code units per second. */
const FINISH_RATE = 200;
/** Seconds the tail may take once the answer has finished: it never jumps at once. */
const FINISH_SECONDS = 0.5;

/**
 * Advance `shown` toward `target` by the characters due in `dtMs`.
 *
 * Returns a value between the current `shown` and `target`: never past the
 * target, never going backwards. A non-positive `dtMs` leaves `shown` as is.
 */
export function nextReveal(shown: number, target: number, dtMs: number): number {
  if (dtMs <= 0) return shown;
  const remaining = target - shown;
  if (remaining <= 0) return target;
  const rate = Math.max(BASE_RATE, remaining / CATCH_UP_SECONDS);
  const due = (rate * dtMs) / 1000;
  return Math.min(target, shown + due);
}

/**
 * Advance `shown` toward `target` after the answer has finished.
 *
 * The tail left over when streaming stops is revealed at
 * `max(200, remaining / 0.5)` code units per second, so a 300-character backlog
 * catches up in about half a second instead of appearing in a single jump. The
 * result never passes the target and never goes backwards; a non-positive
 * `dtMs` leaves `shown` as is.
 */
export function finishReveal(shown: number, target: number, dtMs: number): number {
  if (dtMs <= 0) return shown;
  const remaining = target - shown;
  if (remaining <= 0) return target;
  const rate = Math.max(FINISH_RATE, remaining / FINISH_SECONDS);
  const due = (rate * dtMs) / 1000;
  return Math.min(target, shown + due);
}

/**
 * The first `n` UTF-16 code units of `text`, backing off one unit when the cut
 * would split a surrogate pair.
 */
export function safeCut(text: string, n: number): string {
  const cut = Math.floor(n);
  if (cut <= 0) return "";
  if (cut >= text.length) return text;
  const code = text.charCodeAt(cut - 1);
  if (code >= 0xd800 && code <= 0xdbff) {
    const next = text.charCodeAt(cut);
    if (next >= 0xdc00 && next <= 0xdfff) return text.slice(0, cut - 1);
  }
  return text.slice(0, cut);
}
