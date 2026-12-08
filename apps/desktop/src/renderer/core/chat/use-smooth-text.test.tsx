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
    const { result, rerender } = renderHook(
      ({ streaming }: { streaming: boolean }) => useSmoothText(text, streaming),
      { initialProps: { streaming: true } },
    );
    expect(result.current.text).toBe("");
    expect(result.current.done).toBe(false);

    frame(0);
    expect(result.current.text).toBe("");

    frame(1000);
    const partial = result.current.text;
    expect(partial.length).toBeGreaterThan(0);
    expect(partial.length).toBeLessThan(text.length);
    expect(result.current.done).toBe(false);

    frame(2000);
    expect(result.current.text).toBe(text);
    // Still streaming, so not done: more text may still arrive.
    expect(result.current.done).toBe(false);

    rerender({ streaming: false });
    expect(result.current).toEqual({ text, done: true });
  });

  it("catches up in about half a second after the answer stops streaming", () => {
    const text = "a".repeat(300);
    const { result, rerender } = renderHook(
      ({ streaming }: { streaming: boolean }) => useSmoothText(text, streaming),
      { initialProps: { streaming: true } },
    );

    frame(0);
    frame(1000);
    const revealed = result.current.text.length;
    expect(revealed).toBeGreaterThan(0);
    expect(revealed).toBeLessThan(text.length);

    // The answer stops arriving: the rest must not appear in a single jump.
    rerender({ streaming: false });
    expect(result.current.text.length).toBe(revealed);
    expect(result.current.done).toBe(false);

    frame(1016);
    expect(result.current.text.length).toBe(revealed);

    frame(1200);
    const middle = result.current.text.length;
    expect(middle).toBeGreaterThan(revealed);
    expect(middle).toBeLessThan(text.length);
    expect(result.current.done).toBe(false);

    // About half a second after streaming stopped, the tail is fully revealed.
    frame(1516);
    expect(result.current.text).toBe(text);
    expect(result.current.done).toBe(true);
  });

  it("stops the animation loop once the tail has caught up", () => {
    const text = "a".repeat(120);
    const { result, rerender } = renderHook(
      ({ streaming }: { streaming: boolean }) => useSmoothText(text, streaming),
      { initialProps: { streaming: true } },
    );

    frame(0);
    frame(1000);
    rerender({ streaming: false });
    frame(1016);
    frame(4016);
    expect(result.current.text).toBe(text);
    expect(callbacks.size).toBe(0);
  });

  it("shows the whole text at once for a message that mounts already finished", () => {
    const text = "already done";
    const { result } = renderHook(() => useSmoothText(text, false));
    expect(result.current).toEqual({ text, done: true });
  });

  it("shows the whole text at once under reduced motion", () => {
    reduced = true;
    const text = "no animation here";
    const { result } = renderHook(() => useSmoothText(text, true));
    expect(result.current).toEqual({ text, done: true });
  });
});
