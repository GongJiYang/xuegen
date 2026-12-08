/**
 * Reveal a streaming answer at a steady rate.
 *
 * Text accumulates through `requestAnimationFrame` so the visible answer grows
 * smoothly instead of jumping on each network chunk. When streaming stops while
 * characters are still hidden, the tail keeps catching up (`finishReveal`) and
 * stops once it reaches the full text. A message that was already finished when
 * it mounted (an old message) and the reduced-motion preference show the whole
 * text at once. The rAF loop is the only side effect; the math is in
 * `smooth-text.ts`.
 */

import { useEffect, useState } from "react";
import { prefersReducedMotion } from "../motion/index.js";
import { finishReveal, nextReveal, safeCut } from "./smooth-text.js";

/** The visible prefix of `markdown`, and whether it has caught up. */
export interface SmoothText {
  /** The visible prefix of `markdown` for this frame. */
  text: string;
  /**
   * True once the answer has stopped streaming and the visible text has caught
   * up with the whole of `markdown`. While the answer is still arriving this is
   * false even when the reveal happens to be level with it.
   */
  done: boolean;
}

/** The visible prefix of `markdown`, plus whether it is still growing. */
export function useSmoothText(markdown: string, streaming: boolean): SmoothText {
  const reduced = prefersReducedMotion();
  // A message that mounts already finished (an old message in the thread) starts
  // out with its whole text shown; one that arrives streaming starts at nothing
  // and grows frame by frame.
  const [shown, setShown] = useState(streaming ? 0 : markdown.length);
  const caughtUp = shown >= markdown.length;
  // `done` means "nothing more to reveal": not merely level with the text while
  // more is still coming, but stopped and fully shown.
  const done = reduced || (!streaming && caughtUp);

  useEffect(() => {
    if (done) return;
    const target = markdown.length;
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number): void => {
      const dtMs = last === null ? 0 : now - last;
      last = now;
      setShown((current) => {
        // A replacement can shorten the text; clamp so we never show stale
        // characters, then advance toward the new target.
        const from = Math.min(current, target);
        // While the answer is still arriving, stay within ~1.5s of it; once it
        // has stopped, catch the tail up in about half a second.
        return streaming ? nextReveal(from, target, dtMs) : finishReveal(from, target, dtMs);
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [markdown, streaming, done]);

  return { text: reduced ? markdown : safeCut(markdown, Math.min(shown, markdown.length)), done };
}
