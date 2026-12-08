/**
 * Reveal a streaming answer at a steady rate.
 *
 * Text accumulates through `requestAnimationFrame` so the visible answer grows
 * smoothly instead of jumping on each network chunk. When the answer finishes,
 * or the system asks for reduced motion, the full text shows at once. The rAF
 * loop is the only side effect; the math is in `smooth-text.ts`.
 */

import { useEffect, useState } from "react";
import { prefersReducedMotion } from "../motion/index.js";
import { nextReveal, safeCut } from "./smooth-text.js";

/** The visible prefix of `markdown` for this frame. */
export function useSmoothText(markdown: string, streaming: boolean): string {
  const [shown, setShown] = useState(0);
  const instant = !streaming || prefersReducedMotion();

  useEffect(() => {
    if (!streaming || prefersReducedMotion()) return;
    const target = markdown.length;
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number): void => {
      const dtMs = last === null ? 0 : now - last;
      last = now;
      // A replacement can shorten the text; clamp so we never show stale
      // characters, then advance toward the new target.
      setShown((current) => nextReveal(Math.min(current, target), target, dtMs));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [markdown, streaming]);

  return instant ? markdown : safeCut(markdown, Math.min(shown, markdown.length));
}
