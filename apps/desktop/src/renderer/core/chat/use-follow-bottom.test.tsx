/**
 * Follow-bottom behaviour.
 *
 * jsdom does not lay out, so the pane's scroll metrics are faked and the two
 * observers are stubbed into a manual trigger. The test drives the state machine:
 * growing content follows while near the bottom, stops when the user scrolls up,
 * and resumes on `scrollToBottom`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useRef, type RefObject } from "react";
import { NEAR_BOTTOM_PX, useFollowBottom } from "./use-follow-bottom.js";

/** A manual ResizeObserver/MutationObserver: the test fires `trigger()`. */
class ManualObserver {
  static instances: ManualObserver[] = [];
  callback: () => void;
  constructor(callback: () => void) {
    this.callback = callback;
    ManualObserver.instances.push(this);
  }
  observe(): void {}
  disconnect(): void {}
  unobserve(): void {}
  takeRecords(): [] {
    return [];
  }
  trigger(): void {
    this.callback();
  }
}

let frames: { id: number; callback: FrameRequestCallback }[] = [];
let nextFrameId = 1;

function installFrameStub(): void {
  frames = [];
  nextFrameId = 1;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextFrameId++;
    frames.push({ id, callback });
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames = frames.filter((frame) => frame.id !== id);
  });
}

function flushFrames(): void {
  const due = frames;
  frames = [];
  for (const frame of due) frame.callback(0);
}

function triggerObservers(): void {
  for (const observer of ManualObserver.instances) observer.trigger();
}

function grow(): void {
  triggerObservers();
  flushFrames();
}

/** A scrollable element whose metrics the test controls. */
function fakePane(metrics: { scrollHeight: number; clientHeight: number }): {
  element: HTMLElement;
  get(): number;
  grow(by: number): void;
  resize(next: { scrollHeight?: number; clientHeight?: number }): void;
  fireScroll(): void;
  reads(): number;
} {
  const element = document.createElement("div");
  let top = 0;
  let readCount = 0;
  // Mutable metrics: a shorter session replaces both sizes at once.
  const size = { scrollHeight: metrics.scrollHeight, clientHeight: metrics.clientHeight };
  Object.defineProperty(element, "scrollHeight", {
    get: () => {
      readCount += 1;
      return size.scrollHeight;
    },
    configurable: true,
  });
  Object.defineProperty(element, "clientHeight", {
    get: () => {
      readCount += 1;
      return size.clientHeight;
    },
    configurable: true,
  });
  Object.defineProperty(element, "scrollTop", {
    get: () => top,
    set: (next: number) => {
      top = next;
    },
    configurable: true,
  });
  return {
    element,
    get: () => top,
    grow: (by) => {
      size.scrollHeight += by;
    },
    resize: (next) => {
      size.scrollHeight = next.scrollHeight ?? size.scrollHeight;
      size.clientHeight = next.clientHeight ?? size.clientHeight;
    },
    fireScroll: () => element.dispatchEvent(new Event("scroll")),
    reads: () => readCount,
  };
}

function useFollowOn(element: HTMLElement) {
  const ref = useRef<HTMLElement | null>(element);
  return useFollowBottom(ref);
}

function useFollowOff(element: HTMLElement) {
  const ref = useRef<HTMLElement | null>(element);
  return useFollowBottom(ref, { enabled: false });
}

/** Give an element a viewport position, which jsdom does not compute. */
function place(element: HTMLElement, top: number): void {
  element.getBoundingClientRect = () =>
    ({ top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
}

describe("useFollowBottom", () => {
  beforeEach(() => {
    ManualObserver.instances = [];
    vi.stubGlobal("ResizeObserver", ManualObserver);
    vi.stubGlobal("MutationObserver", ManualObserver);
    installFrameStub();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("follows content growth while at the bottom", () => {
    const pane = fakePane({ scrollHeight: 100, clientHeight: 100 });
    const { result } = renderHook(() => useFollowOn(pane.element));
    expect(result.current.atBottom).toBe(true);

    // The content grows by 200px; following pins scrollTop to the new height.
    pane.grow(200);
    act(() => grow());
    expect(pane.get()).toBe(300);
    expect(result.current.atBottom).toBe(true);
  });

  it("pauses following after the user scrolls up", () => {
    const pane = fakePane({ scrollHeight: 300, clientHeight: 100 });
    const { result } = renderHook(() => useFollowOn(pane.element));

    // The user scrolls up: 300 - 10 - 100 = 190px from the bottom, well past 48.
    pane.element.scrollTop = 10;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(false);

    // Growth no longer moves the pane.
    pane.grow(100);
    act(() => grow());
    expect(pane.get()).toBe(10);
  });

  it("resumes following from scrollToBottom", () => {
    const pane = fakePane({ scrollHeight: 300, clientHeight: 100 });
    const { result } = renderHook(() => useFollowOn(pane.element));

    pane.element.scrollTop = 0;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(false);

    act(() => result.current.scrollToBottom());
    expect(result.current.atBottom).toBe(true);
    expect(pane.get()).toBe(300);

    pane.grow(50);
    act(() => grow());
    expect(pane.get()).toBe(350);
  });

  it("pins a new answer's opening line to the top, then stops following", () => {
    const pane = fakePane({ scrollHeight: 1000, clientHeight: 300 });
    place(pane.element, 100);
    const anchor = document.createElement("div");
    place(anchor, 400);
    const anchorRef: RefObject<HTMLElement | null> = { current: anchor };

    const { result } = renderHook(() =>
      useFollowBottom(useRef<HTMLElement | null>(pane.element), {
        answer: { key: "a1", elementRef: anchorRef },
        answerStreaming: true,
      }),
    );

    // 400 - 100 = 300: the answer's start is now at the viewport top.
    expect(pane.get()).toBe(300);
    expect(result.current.atBottom).toBe(false);

    // Subsequent growth does not chase the bottom.
    pane.grow(400);
    act(() => grow());
    expect(pane.get()).toBe(300);
  });

  it("resumes bottom-following after scrollToBottom", () => {
    const pane = fakePane({ scrollHeight: 1000, clientHeight: 300 });
    place(pane.element, 100);
    const anchor = document.createElement("div");
    place(anchor, 400);
    const anchorRef: RefObject<HTMLElement | null> = { current: anchor };

    const { result } = renderHook(() =>
      useFollowBottom(useRef<HTMLElement | null>(pane.element), {
        answer: { key: "a1", elementRef: anchorRef },
        answerStreaming: true,
      }),
    );

    act(() => result.current.scrollToBottom());
    expect(result.current.atBottom).toBe(true);
    expect(pane.get()).toBe(1000);

    pane.grow(100);
    act(() => grow());
    expect(pane.get()).toBe(1100);
  });

  it("does not yank a reader who already scrolled up", () => {
    const pane = fakePane({ scrollHeight: 300, clientHeight: 100 });
    place(pane.element, 0);
    const anchor = document.createElement("div");
    place(anchor, 120);
    const anchorRef: RefObject<HTMLElement | null> = { current: anchor };

    const { result, rerender } = renderHook(
      ({ streaming, key }: { streaming: boolean; key: string | null }) =>
        useFollowBottom(useRef<HTMLElement | null>(pane.element), {
          answer: key ? { key, elementRef: anchorRef } : null,
          answerStreaming: streaming,
        }),
      { initialProps: { streaming: false, key: null } as { streaming: boolean; key: string | null } },
    );

    pane.element.scrollTop = 10;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(false);

    rerender({ streaming: true, key: "a1" });
    expect(pane.get()).toBe(10);
  });

  it("treats a small offset (within the threshold) as still following", () => {
    const pane = fakePane({ scrollHeight: 300, clientHeight: 100 });
    const { result } = renderHook(() => useFollowOn(pane.element));

    // 300 - (300 - 100 - 20) - 100 = 20px from the bottom, inside NEAR_BOTTOM_PX.
    pane.element.scrollTop = 300 - 100 - (NEAR_BOTTOM_PX - 20);
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(true);
  });

  it("notices when new content fits the pane again (a shorter session)", () => {
    const pane = fakePane({ scrollHeight: 300, clientHeight: 100 });
    const { result } = renderHook(() => useFollowOn(pane.element));

    // A long transcript the reader scrolled up through: 200px below the fold.
    pane.element.scrollTop = 0;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(false);

    // Switching to a session that fits: the offset stays, the content shrinks
    // to the viewport, so the bottom is in view. No scroll event fires for this,
    // only the observers do.
    pane.resize({ scrollHeight: 400, clientHeight: 500 });
    act(() => grow());
    expect(result.current.atBottom).toBe(true);
  });
});

describe("用户往上滚不被拉回", () => {
  beforeEach(() => {
    ManualObserver.instances = [];
    vi.stubGlobal("ResizeObserver", ManualObserver);
    vi.stubGlobal("MutationObserver", ManualObserver);
    installFrameStub();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not yank a reader who scrolled up before the scroll event fired", () => {
    const pane = fakePane({ scrollHeight: 1000, clientHeight: 400 });
    const { result } = renderHook(() => useFollowOn(pane.element));
    pane.element.scrollTop = 600;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(true);

    // The wheel already moved scrollTop, but the scroll event lands a frame later.
    pane.element.scrollTop = 580;
    pane.grow(50);
    act(() => grow());

    expect(pane.get()).toBe(580);
    expect(result.current.atBottom).toBe(false);
  });

  it("stays following when a short transcript has nothing to scroll", () => {
    // scrollHeight 300 < clientHeight 400: no overflow, so wheeling up must not
    // surface "back to latest" in a short conversation.
    const pane = fakePane({ scrollHeight: 300, clientHeight: 400 });
    const { result } = renderHook(() => useFollowOn(pane.element));
    expect(result.current.atBottom).toBe(true);

    act(() => {
      pane.element.dispatchEvent(new WheelEvent("wheel", { deltaY: -10 }));
    });

    expect(result.current.atBottom).toBe(true);
  });

  it("leaves following as soon as the reader wheels up", () => {
    const pane = fakePane({ scrollHeight: 1000, clientHeight: 400 });
    const { result } = renderHook(() => useFollowOn(pane.element));
    pane.element.scrollTop = 600;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(true);

    act(() => {
      pane.element.dispatchEvent(new WheelEvent("wheel", { deltaY: -10 }));
    });
    pane.grow(50);
    act(() => grow());

    expect(pane.get()).toBe(600);
    expect(result.current.atBottom).toBe(false);
  });

  it("keeps a small upward scroll until the reader returns to the bottom", () => {
    const pane = fakePane({ scrollHeight: 1000, clientHeight: 400 });
    const { result } = renderHook(() => useFollowOn(pane.element));
    pane.element.scrollTop = 600;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(true);

    pane.element.scrollTop = 580;
    pane.grow(50);
    act(() => grow());
    expect(pane.get()).toBe(580);

    // Growth within NEAR_BOTTOM_PX of the bottom must not re-enable following.
    pane.grow(50);
    act(() => grow());
    expect(pane.get()).toBe(580);
    pane.grow(50);
    act(() => grow());
    expect(pane.get()).toBe(580);

    // Returning to the bottom restores following, and growth chases it again.
    pane.element.scrollTop = pane.element.scrollHeight - pane.element.clientHeight;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(true);

    pane.grow(50);
    act(() => grow());
    expect(pane.get()).toBe(pane.element.scrollHeight);
  });
});

describe("可视高度变化引起的夹紧不算往上滚", () => {
  beforeEach(() => {
    ManualObserver.instances = [];
    vi.stubGlobal("ResizeObserver", ManualObserver);
    vi.stubGlobal("MutationObserver", ManualObserver);
    installFrameStub();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps following when a taller viewport clamps scrollTop", () => {
    const pane = fakePane({ scrollHeight: 1978, clientHeight: 666 });
    const { result } = renderHook(() => useFollowOn(pane.element));
    pane.element.scrollTop = 1312;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(true);

    pane.resize({ clientHeight: 700 });
    pane.element.scrollTop = 1278;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(true);
  });

  it("does not flip following on and off while the layout toggles", () => {
    const pane = fakePane({ scrollHeight: 1978, clientHeight: 666 });
    const { result } = renderHook(() => useFollowOn(pane.element));
    pane.element.scrollTop = 1312;
    act(() => pane.fireScroll());

    const seen: boolean[] = [];
    for (let round = 0; round < 3; round += 1) {
      pane.resize({ clientHeight: 666 });
      pane.element.scrollTop = 1312;
      act(() => pane.fireScroll());
      seen.push(result.current.atBottom);

      pane.resize({ clientHeight: 700 });
      pane.element.scrollTop = 1278;
      act(() => pane.fireScroll());
      seen.push(result.current.atBottom);
    }

    expect(seen).toEqual([true, true, true, true, true, true]);
  });

  it("leaves following when the reader scrolls up for real", () => {
    const pane = fakePane({ scrollHeight: 1978, clientHeight: 700 });
    const { result } = renderHook(() => useFollowOn(pane.element));
    pane.element.scrollTop = 1278;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(true);

    pane.element.scrollTop = 1000;
    act(() => pane.fireScroll());
    expect(result.current.atBottom).toBe(false);
  });
});

describe("合帧与关闭", () => {
  beforeEach(() => {
    ManualObserver.instances = [];
    vi.stubGlobal("ResizeObserver", ManualObserver);
    vi.stubGlobal("MutationObserver", ManualObserver);
    installFrameStub();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("observer 回调只排一帧，同一帧多次变化只读一次布局", () => {
    const pane = fakePane({ scrollHeight: 100, clientHeight: 100 });
    renderHook(() => useFollowOn(pane.element));
    const before = pane.reads();
    pane.grow(100);
    act(() => {
      triggerObservers();
      triggerObservers();
    });
    expect(pane.reads()).toBe(before);
    expect(frames).toHaveLength(1);
    act(() => flushFrames());
    expect(pane.get()).toBe(200);
  });

  it("enabled 为 false 时不挂观察器、不读布局", () => {
    const pane = fakePane({ scrollHeight: 100, clientHeight: 100 });
    const { result } = renderHook(() => useFollowOff(pane.element));
    expect(ManualObserver.instances).toHaveLength(0);
    expect(pane.reads()).toBe(0);
    expect(result.current.atBottom).toBe(true);
  });

  it("卸载时取消还没跑的那一帧", () => {
    const pane = fakePane({ scrollHeight: 100, clientHeight: 100 });
    const { unmount } = renderHook(() => useFollowOn(pane.element));
    pane.grow(100);
    act(() => triggerObservers());
    expect(frames).toHaveLength(1);
    unmount();
    expect(frames).toHaveLength(0);
  });
});
