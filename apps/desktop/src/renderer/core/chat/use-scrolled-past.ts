/**
 * Whether a sentinel element has scrolled wholly above its scroll root's top
 * edge. Used by the 今日条: the 今日卡 is the sentinel, so the strip appears only
 * once the whole card is out of view (a card taller than the window keeps the
 * strip hidden while its top half is still visible).
 *
 * IntersectionObserver does not exist in some test environments; there the hook
 * stays false rather than throwing.
 */

import { useEffect, useState, type RefObject } from "react";

export function useScrolledPast(
  sentinelRef: RefObject<HTMLElement | null>,
  rootRef: RefObject<HTMLElement | null>,
): boolean {
  const [past, setPast] = useState(false);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const sentinel = sentinelRef.current;
    if (sentinel === null) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry === undefined) return;
        setPast(!entry.isIntersecting && entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0));
      },
      { root: rootRef.current, threshold: 0 },
    );
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [sentinelRef, rootRef]);

  return past;
}
