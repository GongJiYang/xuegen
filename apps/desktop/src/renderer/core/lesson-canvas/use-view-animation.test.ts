import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCanvasViewport } from "./use-view-animation.js";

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

beforeEach(() => {
  frames = [];
  nextId = 1;
  now = 0;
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
  globalThis.requestAnimationFrame = originalRaf;
  globalThis.cancelAnimationFrame = originalCancel;
  window.matchMedia = originalMatchMedia;
  vi.restoreAllMocks();
});

describe("useCanvasViewport", () => {
  it("初始值、setView 直接设置", () => {
    const { result } = renderHook(() => useCanvasViewport({ x: 1, y: 2, scale: 1 }));
    expect(result.current.view).toEqual({ x: 1, y: 2, scale: 1 });
    act(() => result.current.setView({ x: 5, y: 6, scale: 0.8 }));
    expect(result.current.view).toEqual({ x: 5, y: 6, scale: 0.8 });
  });

  it("animateTo 在 320ms 内按三次缓出插值到目标", () => {
    const { result } = renderHook(() => useCanvasViewport({ x: 0, y: 0, scale: 1 }));
    act(() => result.current.animateTo({ x: 100, y: 200, scale: 0.5 }));
    expect(frames).toHaveLength(1);
    expect(result.current.view).toEqual({ x: 0, y: 0, scale: 1 });
    flush(160);
    const eased = 1 - (1 - 0.5) ** 3;
    expect(result.current.view.x).toBeCloseTo(100 * eased);
    expect(result.current.view.y).toBeCloseTo(200 * eased);
    expect(result.current.view.scale).toBeCloseTo(1 + (0.5 - 1) * eased);
    expect(frames).toHaveLength(1);
    flush(320);
    expect(result.current.view).toEqual({ x: 100, y: 200, scale: 0.5 });
    expect(frames).toHaveLength(0);
  });

  it("减少动态效果时直接设到目标、不排帧", () => {
    setReducedMotion(true);
    const { result } = renderHook(() => useCanvasViewport({ x: 0, y: 0, scale: 1 }));
    act(() => result.current.animateTo({ x: 100, y: 50, scale: 0.5 }));
    expect(frames).toHaveLength(0);
    expect(result.current.view).toEqual({ x: 100, y: 50, scale: 0.5 });
  });

  it("新的 animateTo 取消上一次，从当前视图出发", () => {
    const { result } = renderHook(() => useCanvasViewport({ x: 0, y: 0, scale: 1 }));
    act(() => result.current.animateTo({ x: 100, y: 0, scale: 1 }));
    flush(160);
    act(() => result.current.animateTo({ x: 0, y: 100, scale: 2 }));
    expect(frames).toHaveLength(1);
    const cancelled = frames[0]?.id;
    expect(cancelled).toBeDefined();
    const before = result.current.view;
    flush(320);
    expect(result.current.view).not.toEqual({ x: 0, y: 100, scale: 2 });
    flush(480);
    expect(result.current.view).toEqual({ x: 0, y: 100, scale: 2 });
    expect(result.current.view.x).not.toBe(before.x);
  });

  it("卸载时取消未完成的帧", () => {
    const { result, unmount } = renderHook(() => useCanvasViewport({ x: 0, y: 0, scale: 1 }));
    act(() => result.current.animateTo({ x: 100, y: 0, scale: 1 }));
    expect(frames).toHaveLength(1);
    unmount();
    expect(frames).toHaveLength(0);
  });
});
