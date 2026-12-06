/**
 * usePresence keeps a value that just went null on screen for `leaveMs` so the
 * skin can play a leave animation before it unmounts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { usePresence } from "./use-presence.js";

describe("usePresence", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows a non-null value without leaving", () => {
    const { result } = renderHook(() => usePresence("a", 160));
    expect(result.current.shown).toBe("a");
    expect(result.current.leaving).toBe(false);
  });

  it("keeps the last value for leaveMs after it goes null, then drops it", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string | null }) => usePresence(value, 160),
      { initialProps: { value: "a" as string | null } },
    );

    rerender({ value: null });
    expect(result.current.shown).toBe("a");
    expect(result.current.leaving).toBe(true);

    act(() => {
      vi.advanceTimersByTime(159);
    });
    expect(result.current.shown).toBe("a");
    expect(result.current.leaving).toBe(true);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.shown).toBeNull();
    expect(result.current.leaving).toBe(false);
  });

  it("cancels leaving when the value comes back", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string | null }) => usePresence(value, 160),
      { initialProps: { value: "a" as string | null } },
    );

    rerender({ value: null });
    expect(result.current.leaving).toBe(true);

    rerender({ value: "b" });
    expect(result.current.shown).toBe("b");
    expect(result.current.leaving).toBe(false);

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current.shown).toBe("b");
    expect(result.current.leaving).toBe(false);
  });

  it("clears its timer on unmount", () => {
    const { rerender, unmount } = renderHook(
      ({ value }: { value: string | null }) => usePresence(value, 160),
      { initialProps: { value: "a" as string | null } },
    );

    rerender({ value: null });
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
