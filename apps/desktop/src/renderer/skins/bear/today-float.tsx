/**
 * Bear 今日条 + floating 今日卡 (design plan-map-1208 ①).
 *
 * The 今日卡 scrolls away with the transcript; once it is wholly above the pane
 * the 今日条 sticks to the top. Clicking the strip floats the very same card
 * under it (checks and buttons keep working), fading the conversation behind.
 * The card, strip and sentinel are siblings under `.bear-pane` so they share the
 * card's width.
 */

import { Fragment, useEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject } from "react";
import { todayStrip, todayStripStrings } from "../../core/board/today-strip.js";
import { useScrolledPast } from "../../core/chat/use-scrolled-past.js";
import { useTodayView } from "./today-strip-store.js";

export function TodayFloat({
  card,
  paneRef,
}: {
  card: ReactNode;
  paneRef: RefObject<HTMLDivElement | null>;
}): ReactElement {
  const stripRef = useRef<HTMLButtonElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const past = useScrolledPast(sentinelRef, paneRef);
  const strip = todayStrip(useTodayView());
  const [open, setOpen] = useState(false);
  // Collapse as soon as the card is visible again. Adjusting state during render
  // is React's idiom for "reset when an input changes"; an effect would cascade.
  const [previousPast, setPreviousPast] = useState(past);
  if (past !== previousPast) {
    setPreviousPast(past);
    if (!past) setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (cardRef.current?.contains(target) || stripRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    <Fragment>
      {past && strip !== null && (
        <button
          type="button"
          className="bear-today-strip"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          ref={stripRef}
        >
          <span className="bear-today-strip-dot" aria-hidden="true" />
          <b>{todayStripStrings.today}</b>
          <span className="bear-today-strip-head">{strip.headline}</span>
          {strip.lesson !== null && (
            <span className="bear-today-strip-item bear-today-strip-lesson">
              {todayStripStrings.lesson(strip.lesson)}
            </span>
          )}
          {strip.read !== null && (
            <span className="bear-today-strip-item">
              {todayStripStrings.read(strip.read.done, strip.read.total)}
            </span>
          )}
          {strip.routine !== null && (
            <span className="bear-today-strip-item">
              {todayStripStrings.routine(strip.routine.done, strip.routine.total)}
            </span>
          )}
          <span className="bear-today-strip-open">{open ? todayStripStrings.close : todayStripStrings.open}</span>
        </button>
      )}
      <div className="bear-today-card bear-card" ref={cardRef} data-floating={open && past ? "" : undefined}>
        {card}
      </div>
      <div className="bear-today-sentinel" ref={sentinelRef} aria-hidden="true" />
    </Fragment>
  );
}
