import { useEffect, useLayoutEffect, useRef, useState, type JSX } from "react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import { paneBoxes, paneTitle, scrollToShow, type Pane } from "../../core/lesson-article/stack.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { paneLinkKey, termClickTarget, useOpenTermLinks } from "./article-links.js";
import { BookPaneBody, CardPaneBody, PaneBacklinks, TermPaneBody } from "./article-pane-bodies.js";
import { DUR, EASE_EM } from "./motion-tokens.js";

const OPEN_TRANSITION: Transition = { duration: DUR.enter, ease: EASE_EM };
const SLIDE_TRANSITION: Transition = { duration: DUR.enter, ease: EASE_EM };
const EXIT_TRANSITION: Transition = { duration: DUR.fast, ease: "easeOut" };

function PaneView({
  article,
  course,
  pane,
  index,
  spine,
  reduceMotion,
  onSpine,
}: {
  article: ArticleState;
  course: string | null;
  pane: Pane;
  index: number;
  spine: boolean;
  reduceMotion: boolean;
  onSpine(index: number): void;
}): JSX.Element {
  const ref = useRef<HTMLElement | null>(null);
  useOpenTermLinks(ref, article.stack.activeLinks, index);
  return (
    <motion.section
      className="bear-article-pane"
      ref={ref}
      data-spine={spine ? "" : undefined}
      style={{ left: index * 40 }}
      initial={reduceMotion ? false : { x: 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1, transition: reduceMotion ? { duration: 0 } : SLIDE_TRANSITION }}
      exit={
        reduceMotion
          ? { opacity: 0, transition: { duration: 0 } }
          : { opacity: 0, transition: EXIT_TRANSITION }
      }
      onClick={(event) => {
        const found = event.target instanceof Element ? event.target.closest(".xg-term") : null;
        if (!(found instanceof HTMLElement)) return;
        const target = termClickTarget(found);
        if (target === null) return;
        event.preventDefault();
        event.stopPropagation();
        article.stack.open(target, index, paneLinkKey(index, target));
      }}
    >
      <button
        type="button"
        className="bear-article-spine"
        aria-label={paneTitle(pane.target)}
        onClick={(event) => {
          event.stopPropagation();
          onSpine(index);
        }}
      >
        {paneTitle(pane.target)}
      </button>
      <div className="bear-article-pane-body">
        <header className="bear-article-pane-head">
          <span>{paneTitle(pane.target)}</span>
          <button
            type="button"
            className="bear-link bear-link--soft"
            aria-label={articleStrings.closePane}
            onClick={() => article.stack.close(index)}
          >
            ✕
          </button>
        </header>
        {pane.target.kind === "term" && <TermPaneBody target={pane.target} />}
        {pane.target.kind === "book" && (
          <BookPaneBody article={article} course={course} index={index} target={pane.target} />
        )}
        {pane.target.kind === "card" && <CardPaneBody article={article} target={pane.target} />}
        <PaneBacklinks article={article} index={index} target={pane.target} />
      </div>
    </motion.section>
  );
}

export function ArticleStack({
  article,
  course,
}: {
  article: ArticleState;
  course: string | null;
}): JSX.Element | null {
  const scroller = useRef<HTMLDivElement | null>(null);
  const reduceMotion = useReducedMotion() === true;
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewport, setViewport] = useState(0);
  const panes = article.stack.panes;
  const boxes = paneBoxes(panes.length, scrollLeft, viewport);
  const previous = useRef({ count: 0, key: "" });

  useLayoutEffect(() => {
    const host = scroller.current;
    if (host === null) return;
    setViewport(host.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setViewport(host.clientWidth));
    observer.observe(host);
    return () => observer.disconnect();
  }, [panes.length]);

  useEffect(() => {
    const host = scroller.current;
    if (host === null || panes.length === 0) {
      previous.current = { count: 0, key: "" };
      return;
    }
    const last = panes[panes.length - 1];
    const before = previous.current;
    previous.current = { count: panes.length, key: last?.key ?? "" };
    if (last === undefined) return;
    if (panes.length < before.count) return;
    if (panes.length === before.count && last.key === before.key) return;
    const left = host.scrollWidth;
    if (typeof host.scrollTo === "function") {
      host.scrollTo({ left, behavior: reduceMotion ? "auto" : "smooth" });
    } else {
      host.scrollLeft = left;
    }
  }, [panes, reduceMotion]);

  const toSpine = (index: number): void => {
    const host = scroller.current;
    if (host === null) return;
    const left = scrollToShow(index, panes.length, viewport);
    if (typeof host.scrollTo === "function") {
      host.scrollTo({ left, behavior: reduceMotion ? "auto" : "smooth" });
    } else {
      host.scrollLeft = left;
    }
  };

  if (panes.length === 0) return null;
  return (
    <motion.div
      className="bear-article-stack"
      ref={scroller}
      onScroll={(event) => setScrollLeft(event.currentTarget.scrollLeft)}
      initial={reduceMotion ? false : { width: 0, opacity: 0 }}
      animate={{
        width: "100%",
        opacity: 1,
        transition: reduceMotion ? { duration: 0 } : OPEN_TRANSITION,
      }}
    >
      <AnimatePresence initial={false}>
        {panes.map((pane, index) => (
          <PaneView
            key={pane.key}
            article={article}
            course={course}
            pane={pane}
            index={index}
            spine={boxes[index]?.spine ?? false}
            reduceMotion={reduceMotion}
            onSpine={toSpine}
          />
        ))}
      </AnimatePresence>
    </motion.div>
  );
}
