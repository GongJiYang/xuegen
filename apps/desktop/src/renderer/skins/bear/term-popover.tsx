/**
 * Bear 术语悬停小框（terms-1208 A）：a small card under a marked word.
 *
 * Listens on the pane through event delegation, so one listener serves every
 * `.xg-term` the stream adds. Hover waits 300ms; leaving waits 200ms. Clicking
 * pins it until a click elsewhere or Escape. The popover never decides what a
 * term is: it reads the index and the two actions through core contexts.
 */

import { useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { TermActionsContext } from "../../core/terms/actions.js";
import { useTermInfo } from "../../core/terms/context.js";
import { termStrings } from "../../core/terms/strings.js";
import type { TermInfo } from "../../core/terms/term-index.js";
import type { ChatMessage } from "@shared/protocol.js";
import type { ReaderView } from "../../core/board/use-reader.js";
import { Markdown } from "./content.js";
import { Reader } from "./reader.js";

const SHOW_DELAY = 300;
const HIDE_DELAY = 200;
const WIDTH = 320;
const MARGIN = 12;
const GAP = 6;

interface PopState {
  info: TermInfo;
  left: number;
  top: number;
  /** The word's top / bottom relative to the pane's scroll content. */
  anchorTop: number;
  anchorBottom: number;
}

/** The nearest marked word from an event target, if any. */
function termOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const found = target.closest(".xg-term");
  return found instanceof HTMLElement ? found : null;
}

export function TermPopover({
  pane,
  onTermClick,
}: {
  pane: RefObject<HTMLElement | null>;
  onTermClick?: ((term: string, subject: string | null, target: HTMLElement) => boolean) | undefined;
}): React.ReactElement | null {
  const lookup = useTermInfo();
  const lookupRef = useRef(lookup);
  const onTermClickRef = useRef(onTermClick);
  useEffect(() => {
    lookupRef.current = lookup;
    onTermClickRef.current = onTermClick;
  });
  const actions = useContext(TermActionsContext);
  const [pop, setPop] = useState<PopState | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLElement | null>(null);
  const pinnedRef = useRef(false);
  const showTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);

  useEffect(() => {
    const host = pane.current;
    if (host === null) return;

    const clearShow = (): void => {
      if (showTimer.current !== null) window.clearTimeout(showTimer.current);
      showTimer.current = null;
    };
    const clearHide = (): void => {
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    };
    const close = (): void => {
      clearShow();
      clearHide();
      pinnedRef.current = false;
      if (activeRef.current !== null) activeRef.current.removeAttribute("data-open");
      activeRef.current = null;
      setPop(null);
    };

    // Place below first; the layout effect below corrects it once the card's
    // real height is known, so an above-placement clears the word itself.
    const place = (element: HTMLElement, info: TermInfo): PopState => {
      const frame = host.getBoundingClientRect();
      const rect = element.getBoundingClientRect();
      const rawLeft = rect.left - frame.left + host.scrollLeft;
      const maxLeft = host.clientWidth - WIDTH - MARGIN;
      const left = Math.max(MARGIN, Math.min(rawLeft, maxLeft));
      const anchorTop = rect.top - frame.top + host.scrollTop;
      const anchorBottom = rect.bottom - frame.top + host.scrollTop;
      return { info, left, anchorTop, anchorBottom, top: anchorBottom + GAP };
    };

    const show = (element: HTMLElement, pin: boolean): void => {
      clearShow();
      clearHide();
      const key = element.dataset["term"];
      if (key === undefined) return;
      const info = lookupRef.current(key, element.dataset["subject"] ?? null);
      if (info === null) return;
      if (activeRef.current !== null && activeRef.current !== element) {
        activeRef.current.removeAttribute("data-open");
      }
      activeRef.current = element;
      element.setAttribute("data-open", "");
      pinnedRef.current = pin;
      setPop(place(element, info));
    };

    const scheduleHide = (): void => {
      if (pinnedRef.current) return;
      clearHide();
      hideTimer.current = window.setTimeout(close, HIDE_DELAY);
    };

    const onOver = (event: MouseEvent): void => {
      const target = termOf(event.target);
      if (target === null) return;
      clearHide();
      if (activeRef.current !== target) {
        clearShow();
        showTimer.current = window.setTimeout(() => show(target, false), SHOW_DELAY);
      }
    };
    const onOut = (event: MouseEvent): void => {
      const target = termOf(event.target);
      if (target === null || target !== activeRef.current) return;
      const next = event.relatedTarget;
      if (next instanceof Node && popRef.current !== null && popRef.current.contains(next)) return;
      clearShow();
      scheduleHide();
    };
    const onClick = (event: MouseEvent): void => {
      const target = termOf(event.target);
      if (target !== null) {
        const key = target.dataset["term"] ?? "";
        const subject = target.dataset["subject"] ?? null;
        if (onTermClickRef.current?.(key, subject, target) === true) return;
        show(target, true);
        return;
      }
      if (popRef.current !== null && event.target instanceof Node && popRef.current.contains(event.target)) return;
      if (activeRef.current !== null) close();
    };
    const onDocKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && activeRef.current !== null) close();
    };
    const onDocClick = (event: MouseEvent): void => {
      if (activeRef.current === null) return;
      const target = event.target;
      if (target instanceof Node && popRef.current !== null && popRef.current.contains(target)) return;
      if (termOf(target) !== null) return;
      // Clicks inside the pane are the pane listener's job (they may pick a term).
      if (target instanceof Node && host.contains(target)) return;
      close();
    };
    const onDocWheel = (event: WheelEvent): void => {
      if (!event.defaultPrevented) return;
      if (activeRef.current === null && showTimer.current === null) return;
      close();
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = termOf(event.target);
      if (target === null) return;
      event.preventDefault();
      show(target, true);
    };

    host.addEventListener("mouseover", onOver);
    host.addEventListener("mouseout", onOut);
    host.addEventListener("click", onClick);
    host.addEventListener("keydown", onKey);
    document.addEventListener("keydown", onDocKey);
    document.addEventListener("click", onDocClick);
    document.addEventListener("wheel", onDocWheel, { passive: true });
    return () => {
      host.removeEventListener("mouseover", onOver);
      host.removeEventListener("mouseout", onOut);
      host.removeEventListener("click", onClick);
      host.removeEventListener("keydown", onKey);
      document.removeEventListener("keydown", onDocKey);
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("wheel", onDocWheel);
      clearShow();
      clearHide();
    };
  }, [pane]);

  // Measure the rendered card and flip it above the word when it does not fit
  // below, keeping the card clear of the word by GAP.
  useLayoutEffect(() => {
    const host = pane.current;
    const card = popRef.current;
    if (pop === null || host === null || card === null) return;
    const height = card.offsetHeight;
    const visibleTop = pop.anchorTop - host.scrollTop;
    const roomBelow = host.clientHeight - (pop.anchorBottom - host.scrollTop);
    const below = roomBelow >= height + GAP || visibleTop < height + GAP;
    const top = below ? pop.anchorBottom + GAP : pop.anchorTop - height - GAP;
    if (top !== pop.top) setPop({ ...pop, top });
  }, [pop, pane]);

  if (pop === null) return null;
  const info = pop.info;
  return (
    <div
      ref={popRef}
      className="bear-pop bear-term-pop"
      role="dialog"
      aria-label={info.term}
      style={{ left: pop.left, top: pop.top }}
      onMouseEnter={() => {
        if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }}
      onMouseLeave={() => {
        if (pinnedRef.current) return;
        hideTimer.current = window.setTimeout(() => {
          if (activeRef.current !== null) activeRef.current.removeAttribute("data-open");
          activeRef.current = null;
          setPop(null);
        }, HIDE_DELAY);
      }}
    >
      <b>{info.term}</b>
      {info.en !== null && <span className="en">{info.en}</span>}
      <div className="def">
        <Markdown markdown={info.definition ?? termStrings.noDefinition} />
      </div>
      <div className="meta">{termStrings.meta(info.subjectTitle, info.lesson, info.date)}</div>
      <div className="acts">
        <button
          type="button"
          className="bear-link"
          onClick={() => {
            actions?.openPage(info);
            if (activeRef.current !== null) activeRef.current.removeAttribute("data-open");
            activeRef.current = null;
            pinnedRef.current = false;
            setPop(null);
          }}
        >
          {termStrings.openPage}
        </button>
        <button type="button" className="bear-link" onClick={() => actions?.ask(info)}>
          {termStrings.ask}
        </button>
      </div>
    </div>
  );
}

/** The hover card plus the wide reader 「打开概念页」 opens (one mount for the thread). */
export function TermHover({
  pane,
  termReader,
  renderMessage,
  onTermClick,
}: {
  pane: RefObject<HTMLElement | null>;
  termReader: { view: ReaderView | null; onClose(): void } | null;
  renderMessage(message: ChatMessage, thinking: boolean): React.ReactNode;
  onTermClick?: ((term: string, subject: string | null, target: HTMLElement) => boolean) | undefined;
}): React.ReactElement {
  return (
    <>
      <TermPopover pane={pane} onTermClick={onTermClick} />
      {termReader !== null && termReader.view !== null && (
        <Reader
          feed={{ reader: termReader.view, readerNav: null, onCloseReader: termReader.onClose }}
          renderMessage={renderMessage}
        />
      )}
    </>
  );
}
