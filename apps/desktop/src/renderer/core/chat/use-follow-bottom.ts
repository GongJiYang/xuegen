/**
 * Keep a transcript pane anchored to a new answer without chasing it forever.
 *
 * A terminal-style transcript should show the newest answer, but a growing
 * answer makes "follow the bottom" fight the reader: the moment the first lines
 * arrive the rest is already below the fold. Instead, when a new assistant block
 * starts streaming, the pane scrolls that block's start to the top of the
 * viewport once and then stops; the user reads from the beginning and scrolls
 * down at their own pace. Growth still follows normally when no answer is
 * pinned (history loads, tool rows, a resumed reading position).
 *
 * The scroll offset is the only source of intent: within {@link NEAR_BOTTOM_PX}
 * of the bottom the pane is "following", above it the user has taken over. This
 * hook owns that state machine and does the DOM work; the skin only lays out the
 * button. The companion `useScrollMemory` remembers the offset across skin
 * switches, so a paused reader keeps their place when the skin changes.
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type RefObject,
} from "react";

/** How close to the bottom still counts as "following". */
export const NEAR_BOTTOM_PX = 48;

/** The start of the newest answer: a stable key plus the element to pin. */
export interface AnswerStart {
  /** Changes whenever a new assistant block begins. */
  key: string;
  /** The element that marks the answer's beginning. */
  elementRef: RefObject<HTMLElement | null>;
}

export interface FollowBottomOptions {
  /** The newest answer, or null when the last message is not an answer. */
  answer?: AnswerStart | null;
  /** True while that answer is streaming; false clears the pin. */
  answerStreaming?: boolean;
  enabled?: boolean;
}

export interface FollowBottom {
  /** True when the pane is pinned to the bottom (or has no overflow to follow). */
  atBottom: boolean;
  /** Jump to the bottom, resume following, and clear any answer pin. */
  scrollToBottom(): void;
}

/** Distance between the current offset and the pane's bottom. */
function distanceFromBottom(element: HTMLElement): number {
  return element.scrollHeight - element.scrollTop - element.clientHeight;
}

/**
 * Pin a newly started answer's opening line to the viewport top, once.
 *
 * Skipped when the reader has deliberately scrolled up: the pane must not yank
 * someone who is re-reading. The pin is cleared when the answer stops streaming.
 */
function usePinAnswer(
  paneRef: RefObject<HTMLElement | null>,
  answer: AnswerStart | null,
  answerStreaming: boolean,
  atBottomRef: MutableRefObject<boolean>,
  pinnedRef: MutableRefObject<boolean>,
  setFollowing: (value: boolean) => void,
): void {
  const key = answer?.key ?? null;
  const elementRef = answer?.elementRef ?? null;

  useEffect(() => {
    if (!key || !answerStreaming || !elementRef) {
      pinnedRef.current = false;
      return;
    }
    if (!atBottomRef.current) return;
    const pane = paneRef.current;
    const anchor = elementRef.current;
    if (!pane || !anchor) return;
    pinnedRef.current = true;
    const offset = anchor.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    pane.scrollTop = Math.max(0, pane.scrollTop + offset);
    setFollowing(distanceFromBottom(pane) <= NEAR_BOTTOM_PX);
  }, [key, answerStreaming, elementRef, paneRef, atBottomRef, pinnedRef, setFollowing]);
}

/**
 * Chase content growth while the pane is following and no answer is pinned.
 *
 * Resize/mutation on the scroll container's subtree covers streaming deltas and
 * expanding tool rows. A programmatic or user scroll both decide "following"
 * from the resulting offset, so growth below the fold reads as "moved up" only
 * when the user actually left the bottom.
 */
function useFollowGrowth(
  paneRef: RefObject<HTMLElement | null>,
  atBottomRef: MutableRefObject<boolean>,
  pinnedRef: MutableRefObject<boolean>,
  setFollowing: (value: boolean) => void,
  enabled: boolean,
): void {
  useEffect(() => {
    const element = paneRef.current;
    if (!element || !enabled) return;
    // 用户离开底部的意图：往上滚过（滚轮、拖滚动条、按键都算），直到用户自己回到底部才清掉。
    // 只按 scrollTop 变小、而可滚范围（scrollHeight - clientHeight）没变小来判断——内容变短或可视高度变大时浏览器夹紧 scrollTop 不算用户往上滚。
    let left = false;
    let lastTop = element.scrollTop;
    let lastRange = element.scrollHeight - element.clientHeight;
    const movedUp = (): boolean =>
      element.scrollTop < lastTop - 1 && element.scrollHeight - element.clientHeight >= lastRange;
    const remember = (): void => {
      lastTop = element.scrollTop;
      lastRange = element.scrollHeight - element.clientHeight;
    };
    const leave = (): void => {
      left = true;
      setFollowing(false);
    };
    const onScroll = (): void => {
      if (movedUp()) left = true;
      const near = distanceFromBottom(element) <= NEAR_BOTTOM_PX;
      if (near && element.scrollTop > lastTop) left = false; // 往下滚回到了底部
      remember();
      setFollowing(near && !left);
    };
    const onWheel = (event: WheelEvent): void => {
      // Only leave following when there is actually room to scroll: wheeling up
      // in a short transcript that fits the pane must not surface "back to latest".
      if (event.deltaY < 0 && element.scrollTop > 0 && element.scrollHeight - element.clientHeight > NEAR_BOTTOM_PX) {
        leave();
      }
    };
    const follow = (): void => {
      // 滚轮已经改了 scrollTop、scroll 事件还没来：先认作用户往上滚，别拉回去。
      if (movedUp()) {
        remember();
        leave();
        return;
      }
      // Content changed (a new session, a folded block, a shorter transcript):
      // if the bottom is now in view, say so — no scroll event will.
      // Only when the pane was not following: when it already is, the code below
      // keeps the bottom pinned as the content grows.
      if (distanceFromBottom(element) <= NEAR_BOTTOM_PX && !atBottomRef.current && !left) {
        setFollowing(true);
        remember();
        return;
      }
      if (pinnedRef.current || !atBottomRef.current) {
        remember();
        return;
      }
      element.scrollTop = element.scrollHeight;
      remember();
    };
    let frame: number | null = null;
    const cancelFrame = (): void => {
      if (frame === null) return;
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
      else clearTimeout(frame);
      frame = null;
    };
    const schedule = (): void => {
      if (frame !== null) return;
      if (typeof requestAnimationFrame === "function") {
        frame = requestAnimationFrame(() => {
          frame = null;
          follow();
        });
      } else {
        frame = setTimeout(() => {
          frame = null;
          follow();
        }, 0) as unknown as number;
      }
    };
    const resizeObserver = new ResizeObserver(schedule);
    const mutationObserver = new MutationObserver(schedule);
    const content = element.firstElementChild;
    if (content) resizeObserver.observe(content);
    mutationObserver.observe(element, { childList: true, subtree: true, characterData: true });

    element.addEventListener("scroll", onScroll, { passive: true });
    element.addEventListener("wheel", onWheel, { passive: true });
    // Start from the current offset, so a restored reading position decides
    // whether following begins on or off.
    onScroll();
    return () => {
      cancelFrame();
      element.removeEventListener("scroll", onScroll);
      element.removeEventListener("wheel", onWheel);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [paneRef, atBottomRef, pinnedRef, setFollowing, enabled]);
}

/**
 * Follow a scroll container's bottom as its content grows.
 *
 * @param paneRef The scrollable transcript container (the same one passed to
 *   `useScrollMemory`).
 * @param options The newest answer to anchor to, if any.
 */
export function useFollowBottom(
  paneRef: RefObject<HTMLElement | null>,
  options: FollowBottomOptions = {},
): FollowBottom {
  const [atBottom, setAtBottom] = useState(true);
  // Mirror the state in refs so the observers read the latest values without
  // being re-created (which would drop them mid-stream).
  const atBottomRef = useRef(true);
  const pinnedRef = useRef(false);

  const setFollowing = useCallback((value: boolean) => {
    atBottomRef.current = value;
    setAtBottom(value);
  }, []);

  const scrollToBottom = useCallback(() => {
    const element = paneRef.current;
    if (!element) return;
    pinnedRef.current = false;
    element.scrollTop = element.scrollHeight;
    setFollowing(true);
  }, [paneRef, setFollowing]);

  usePinAnswer(paneRef, options.answer ?? null, options.answerStreaming ?? false, atBottomRef, pinnedRef, setFollowing);
  useFollowGrowth(paneRef, atBottomRef, pinnedRef, setFollowing, options.enabled ?? true);

  return { atBottom, scrollToBottom };
}
