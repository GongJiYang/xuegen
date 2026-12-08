import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useSmoothText } from "./use-smooth-text.js";

const originalMatchMedia = window.matchMedia;
const originalRaf = globalThis.requestAnimationFrame;
const originalCancel = globalThis.cancelAnimationFrame;

let reduced = false;
let callbacks = new Map<number, FrameRequestCallback>();
let nextId = 1;

function frame(now: number): void {
  const current = [...callbacks.values()];
  callbacks.clear();
  act(() => {
    for (const callback of current) callback(now);
  });
}

beforeEach(() => {
  reduced = false;
  callbacks = new Map();
  nextId = 1;
  window.matchMedia = ((query: string) => ({
    matches: reduced,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => {
    const id = nextId++;
    callbacks.set(id, callback);
    return id;
  }) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = ((id: number) => {
    callbacks.delete(id);
  }) as typeof cancelAnimationFrame;
});

afterEach(() => {
  cleanup();
  window.matchMedia = originalMatchMedia;
  globalThis.requestAnimationFrame = originalRaf;
  globalThis.cancelAnimationFrame = originalCancel;
});

describe("useSmoothText", () => {
  it("grows the visible text over successive animation frames", () => {
    const text = "a".repeat(100);
    const { result } = renderHook(() => useSmoothText(text, true));
    expect(result.current).toBe("");

    frame(0);
    expect(result.current).toBe("");

    frame(1000);
    const partial = result.current;
    expect(partial.length).toBeGreaterThan(0);
    expect(partial.length).toBeLessThan(text.length);

    frame(2000);
    expect(result.current).toBe(text);
  });

  it("shows the whole text at once when the answer is not streaming", () => {
    const text = "already done";
    const { result } = renderHook(() => useSmoothText(text, false));
    expect(result.current).toBe(text);
  });

  it("shows the whole text at once under reduced motion", () => {
    reduced = true;
    const text = "no animation here";
    const { result } = renderHook(() => useSmoothText(text, true));
    expect(result.current).toBe(text);
  });
});
