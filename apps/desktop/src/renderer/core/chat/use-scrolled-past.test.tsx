/**
 * `useScrolledPast` with a manual IntersectionObserver: jsdom does not scroll,
 * so the test fires the callback with the entry it wants.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { RefObject } from "react";
import { useScrolledPast } from "./use-scrolled-past.js";

interface ManualEntry {
  isIntersecting: boolean;
  boundingClientRect: { bottom: number };
  rootBounds: { top: number } | null;
}

class ManualObserver {
  static instances: ManualObserver[] = [];
  callback: (entries: ManualEntry[]) => void;
  constructor(callback: (entries: ManualEntry[]) => void) {
    this.callback = callback;
    ManualObserver.instances.push(this);
  }
  observe(): void {}
  disconnect(): void {}
  unobserve(): void {}
  takeRecords(): [] {
    return [];
  }
  fire(entry: ManualEntry): void {
    this.callback([entry]);
  }
}

function fire(entry: ManualEntry): void {
  const observer = ManualObserver.instances[0];
  if (observer === undefined) throw new Error("no observer");
  observer.fire(entry);
}

function usePast(): boolean {
  const sentinel: RefObject<HTMLElement | null> = { current: document.createElement("div") };
  const root: RefObject<HTMLElement | null> = { current: document.createElement("div") };
  return useScrolledPast(sentinel, root);
}

describe("useScrolledPast", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    ManualObserver.instances = [];
  });

  it("不相交且 bottom 在 rootBounds.top 之上 → true", () => {
    vi.stubGlobal("IntersectionObserver", ManualObserver);
    const { result } = renderHook(() => usePast());
    act(() => fire({ isIntersecting: false, boundingClientRect: { bottom: -10 }, rootBounds: { top: 0 } }));
    expect(result.current).toBe(true);
  });

  it("不相交但在下方（bottom > rootBounds.top）→ false", () => {
    vi.stubGlobal("IntersectionObserver", ManualObserver);
    const { result } = renderHook(() => usePast());
    act(() => fire({ isIntersecting: false, boundingClientRect: { bottom: 100 }, rootBounds: { top: 0 } }));
    expect(result.current).toBe(false);
  });

  it("相交 → false", () => {
    vi.stubGlobal("IntersectionObserver", ManualObserver);
    const { result } = renderHook(() => usePast());
    act(() => fire({ isIntersecting: true, boundingClientRect: { bottom: -10 }, rootBounds: { top: 0 } }));
    expect(result.current).toBe(false);
  });

  it("不 stub IO → false", () => {
    const { result } = renderHook(() => usePast());
    expect(result.current).toBe(false);
  });
});
