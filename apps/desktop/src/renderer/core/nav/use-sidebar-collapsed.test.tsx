// useSidebarCollapsed：本地记住收起状态，⌘B 切换；窄窗默认收起，可临时展开且不记住。
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { SIDEBAR_KEY, useSidebarCollapsed } from "./use-sidebar-collapsed.js";

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

interface MediaMock {
  fire(matches: boolean): void;
}

function mockMatchMedia(matches: boolean): MediaMock {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const query = {
    matches,
    media: "(max-width: 1399px)",
    onchange: null,
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void): void => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void): void => {
      listeners.delete(listener);
    },
    addListener: (listener: (event: MediaQueryListEvent) => void): void => {
      listeners.add(listener);
    },
    removeListener: (listener: (event: MediaQueryListEvent) => void): void => {
      listeners.delete(listener);
    },
    dispatchEvent: (): boolean => false,
  };
  window.matchMedia = vi.fn().mockReturnValue(query);
  return {
    fire(next: boolean): void {
      query.matches = next;
      for (const listener of listeners) listener({ matches: next } as MediaQueryListEvent);
    },
  };
}

describe("useSidebarCollapsed", () => {
  it("默认展开", () => {
    const { result } = renderHook(() => useSidebarCollapsed());
    expect(result.current[0]).toBe(false);
  });

  it("切换后收起并写入 localStorage", () => {
    const { result } = renderHook(() => useSidebarCollapsed());
    act(() => result.current[1]());
    expect(result.current[0]).toBe(true);
    expect(window.localStorage.getItem(SIDEBAR_KEY)).toBe("1");
  });

  it("⌘B 切回展开", () => {
    const { result } = renderHook(() => useSidebarCollapsed());
    act(() => result.current[1]());
    expect(result.current[0]).toBe(true);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { metaKey: true, key: "b" }));
    });
    expect(result.current[0]).toBe(false);
  });

  it("localStorage 抛错时不崩，按展开处理", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const { result } = renderHook(() => useSidebarCollapsed());
    expect(result.current[0]).toBe(false);
    act(() => result.current[1]());
    expect(result.current[0]).toBe(true);
  });

  describe("窄窗", () => {
    it("默认收起，toggle 可临时展开再收起", () => {
      mockMatchMedia(true);
      const { result } = renderHook(() => useSidebarCollapsed());
      expect(result.current[0]).toBe(true);
      act(() => result.current[1]());
      expect(result.current[0]).toBe(false);
      act(() => result.current[1]());
      expect(result.current[0]).toBe(true);
    });

    it("临时展开不写 localStorage", () => {
      mockMatchMedia(true);
      window.localStorage.setItem(SIDEBAR_KEY, "0");
      const { result } = renderHook(() => useSidebarCollapsed());
      act(() => result.current[1]());
      expect(result.current[0]).toBe(false);
      expect(window.localStorage.getItem(SIDEBAR_KEY)).toBe("0");
    });

    it("展开后宽度跨过断点再回来，又回到收起", () => {
      const media = mockMatchMedia(true);
      const { result } = renderHook(() => useSidebarCollapsed());
      act(() => result.current[1]());
      expect(result.current[0]).toBe(false);
      act(() => media.fire(false));
      expect(result.current[0]).toBe(false);
      act(() => media.fire(true));
      expect(result.current[0]).toBe(true);
    });
  });
});
