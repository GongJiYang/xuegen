import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLiveView } from "./use-live-view.js";

interface Frame {
  id: number;
  callback: FrameRequestCallback;
}

let frames: Frame[] = [];
let nextId = 1;
let now = 0;
const originalRaf = globalThis.requestAnimationFrame;
const originalCancel = globalThis.cancelAnimationFrame;
const originalMatchMedia = window.matchMedia;

function setReducedMotion(reduced: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("prefers-reduced-motion") ? reduced : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

function flush(time: number): void {
  const due = frames;
  frames = [];
  now = time;
  act(() => {
    for (const frame of due) frame.callback(time);
  });
}

function makeWorld(): {
  element: HTMLElement;
  writes: () => number;
  transform: () => string;
} {
  let count = 0;
  let value = "";
  const style = {} as CSSStyleDeclaration;
  Object.defineProperty(style, "transform", {
    get: () => value,
    set: (next: string) => {
      value = next;
      count += 1;
    },
  });
  return {
    element: { style } as unknown as HTMLElement,
    writes: () => count,
    transform: () => value,
  };
}

function makeViewport(): {
  element: HTMLElement;
  style: { backgroundSize: string; backgroundPosition: string };
  dataset: Record<string, string>;
} {
  const style = { backgroundSize: "", backgroundPosition: "" };
  const dataset: Record<string, string> = {};
  return { element: { style, dataset } as unknown as HTMLElement, style, dataset };
}

beforeEach(() => {
  frames = [];
  nextId = 1;
  now = 0;
  vi.useFakeTimers();
  setReducedMotion(false);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => {
    const id = nextId++;
    frames.push({ id, callback });
    return id;
  }) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = ((id: number) => {
    frames = frames.filter((frame) => frame.id !== id);
  }) as typeof cancelAnimationFrame;
});

afterEach(() => {
  vi.useRealTimers();
  globalThis.requestAnimationFrame = originalRaf;
  globalThis.cancelAnimationFrame = originalCancel;
  window.matchMedia = originalMatchMedia;
  vi.restoreAllMocks();
});

describe("useLiveView", () => {
  it("连续三次 set 只在一帧里写一次 DOM，停下 120ms 后 committed 更新一次", () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useLiveView({ x: 0, y: 0, scale: 1 });
    });
    const world = makeWorld();
    const viewport = makeViewport();
    act(() => result.current.attach(world.element, viewport.element));
    expect(world.writes()).toBe(1);
    expect(world.transform()).toBe("translate(0px, 0px) scale(1)");
    expect(viewport.style.backgroundSize).toBe("24px 24px");
    const before = renders;
    const beforeWrites = world.writes();
    act(() => {
      result.current.set({ x: 10, y: 20, scale: 1 });
      result.current.set({ x: 30, y: 40, scale: 0.5 });
      result.current.set({ x: 50, y: 60, scale: 0.8 });
    });
    expect(result.current.get()).toEqual({ x: 50, y: 60, scale: 0.8 });
    expect(frames).toHaveLength(1);
    expect(world.writes()).toBe(beforeWrites);
    expect("moving" in viewport.dataset).toBe(true);
    flush(16);
    expect(world.writes()).toBe(beforeWrites + 1);
    expect(world.transform()).toBe("translate(50px, 60px) scale(0.8)");
    expect(viewport.style.backgroundSize).toBe(`${24 * 0.8}px ${24 * 0.8}px`);
    expect(viewport.style.backgroundPosition).toBe("50px 60px");
    expect(result.current.committed).toEqual({ x: 0, y: 0, scale: 1 });
    act(() => {
      vi.advanceTimersByTime(119);
    });
    expect(result.current.committed).toEqual({ x: 0, y: 0, scale: 1 });
    expect(renders).toBe(before);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.committed).toEqual({ x: 50, y: 60, scale: 0.8 });
    expect(renders).toBe(before + 1);
    expect("moving" in viewport.dataset).toBe(false);
  });

  it("每次 set 重新开始计时，停下之前不提交", () => {
    const { result } = renderHook(() => useLiveView({ x: 0, y: 0, scale: 1 }));
    const world = makeWorld();
    const viewport = makeViewport();
    act(() => result.current.attach(world.element, viewport.element));
    act(() => result.current.set({ x: 10, y: 0, scale: 1 }));
    act(() => {
      vi.advanceTimersByTime(100);
    });
    act(() => result.current.set({ x: 20, y: 0, scale: 1 }));
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(result.current.committed).toEqual({ x: 0, y: 0, scale: 1 });
    act(() => {
      vi.advanceTimersByTime(20);
    });
    expect(result.current.committed).toEqual({ x: 20, y: 0, scale: 1 });
  });

  it("animateTo 320ms 三次缓出，结束后提交 committed", () => {
    const { result } = renderHook(() => useLiveView({ x: 0, y: 0, scale: 1 }));
    const world = makeWorld();
    const viewport = makeViewport();
    act(() => result.current.attach(world.element, viewport.element));
    act(() => result.current.animateTo({ x: 100, y: 200, scale: 0.5 }));
    expect(frames).toHaveLength(1);
    expect(result.current.committed).toEqual({ x: 0, y: 0, scale: 1 });
    flush(160);
    const eased = 1 - (1 - 0.5) ** 3;
    expect(result.current.get().x).toBeCloseTo(100 * eased);
    expect(result.current.get().y).toBeCloseTo(200 * eased);
    expect(result.current.get().scale).toBeCloseTo(1 + (0.5 - 1) * eased);
    expect(result.current.committed).toEqual({ x: 0, y: 0, scale: 1 });
    expect(frames).toHaveLength(1);
    flush(320);
    expect(result.current.get()).toEqual({ x: 100, y: 200, scale: 0.5 });
    expect(result.current.committed).toEqual({ x: 100, y: 200, scale: 0.5 });
    expect(world.transform()).toBe("translate(100px, 200px) scale(0.5)");
    expect(frames).toHaveLength(0);
    expect("moving" in viewport.dataset).toBe(true);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect("moving" in viewport.dataset).toBe(false);
  });

  it("animateTo 结束时调 onDone，中途被新动画取代时不调", () => {
    const { result } = renderHook(() => useLiveView({ x: 0, y: 0, scale: 1 }));
    const world = makeWorld();
    const viewport = makeViewport();
    act(() => result.current.attach(world.element, viewport.element));
    const done = vi.fn();
    act(() => result.current.animateTo({ x: 100, y: 0, scale: 1 }, done));
    expect(done).not.toHaveBeenCalled();
    flush(160);
    expect(done).not.toHaveBeenCalled();
    act(() => result.current.animateTo({ x: 0, y: 100, scale: 1 }));
    flush(1000);
    expect(done).not.toHaveBeenCalled();
    const second = vi.fn();
    act(() => result.current.animateTo({ x: 0, y: 0, scale: 1 }, second));
    flush(2000);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("减少动态效果时 animateTo 直接到位、不排帧", () => {
    setReducedMotion(true);
    const { result } = renderHook(() => useLiveView({ x: 0, y: 0, scale: 1 }));
    const world = makeWorld();
    const viewport = makeViewport();
    act(() => result.current.attach(world.element, viewport.element));
    act(() => result.current.animateTo({ x: 100, y: 50, scale: 0.5 }));
    expect(frames).toHaveLength(0);
    expect(result.current.get()).toEqual({ x: 100, y: 50, scale: 0.5 });
    expect(result.current.committed).toEqual({ x: 100, y: 50, scale: 0.5 });
    expect(world.transform()).toBe("translate(100px, 50px) scale(0.5)");
  });

  it("新的 animateTo 取消上一次，从当前视图出发", () => {
    const { result } = renderHook(() => useLiveView({ x: 0, y: 0, scale: 1 }));
    const world = makeWorld();
    const viewport = makeViewport();
    act(() => result.current.attach(world.element, viewport.element));
    act(() => result.current.animateTo({ x: 100, y: 0, scale: 1 }));
    flush(160);
    act(() => result.current.animateTo({ x: 0, y: 100, scale: 2 }));
    expect(frames).toHaveLength(1);
    flush(320);
    expect(result.current.get()).not.toEqual({ x: 0, y: 100, scale: 2 });
    flush(480);
    expect(result.current.get()).toEqual({ x: 0, y: 100, scale: 2 });
    expect(result.current.committed).toEqual({ x: 0, y: 100, scale: 2 });
  });

  it("set 打断正在进行的 animateTo", () => {
    const { result } = renderHook(() => useLiveView({ x: 0, y: 0, scale: 1 }));
    const world = makeWorld();
    const viewport = makeViewport();
    act(() => result.current.attach(world.element, viewport.element));
    act(() => result.current.animateTo({ x: 100, y: 0, scale: 1 }));
    flush(160);
    act(() => result.current.set({ x: 5, y: 6, scale: 1 }));
    expect(frames).toHaveLength(1);
    expect(result.current.get()).toEqual({ x: 5, y: 6, scale: 1 });
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(result.current.committed).toEqual({ x: 5, y: 6, scale: 1 });
  });

  it("卸载时取消未完成的帧", () => {
    const { result, unmount } = renderHook(() => useLiveView({ x: 0, y: 0, scale: 1 }));
    const world = makeWorld();
    const viewport = makeViewport();
    act(() => result.current.attach(world.element, viewport.element));
    act(() => result.current.animateTo({ x: 100, y: 0, scale: 1 }));
    expect(frames).toHaveLength(1);
    unmount();
    expect(frames).toHaveLength(0);
  });
});
