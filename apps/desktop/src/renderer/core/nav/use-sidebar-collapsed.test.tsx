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
      expect(result.current[2]).toBe(false);
      act(() => result.current[1]());
      expect(result.current[0]).toBe(false);
      expect(result.current[2]).toBe(true);
      act(() => result.current[1]());
      expect(result.current[0]).toBe(true);
      expect(result.current[2]).toBe(false);
    });

    it("展开时算浮着，按 Esc 收回", () => {
      mockMatchMedia(true);
      const { result } = renderHook(() => useSidebarCollapsed());
      act(() => result.current[1]());
      expect(result.current[2]).toBe(true);
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      });
      expect(result.current[0]).toBe(true);
      expect(result.current[2]).toBe(false);
    });

    it("收回回调只收窄窗展开的侧栏", () => {
      mockMatchMedia(true);
      const { result } = renderHook(() => useSidebarCollapsed());
      act(() => result.current[1]());
      act(() => result.current[3]());
      expect(result.current[0]).toBe(true);
      expect(result.current[2]).toBe(false);
    });

    it("Esc 被别的控件用掉时不收", () => {
      mockMatchMedia(true);
      const { result } = renderHook(() => useSidebarCollapsed());
      act(() => result.current[1]());
      const dialog = document.createElement("div");
      dialog.setAttribute("role", "dialog");
      document.body.append(dialog);
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      });
      expect(result.current[2]).toBe(true);
      dialog.remove();
      const menu = document.createElement("div");
      menu.className = "bear-menu";
      document.body.append(menu);
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      });
      expect(result.current[2]).toBe(true);
      menu.remove();
      const search = document.createElement("input");
      search.className = "bear-side-search";
      document.body.append(search);
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      });
      expect(result.current[2]).toBe(true);
      search.remove();
      const prevented = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
      prevented.preventDefault();
      act(() => {
        window.dispatchEvent(prevented);
      });
      expect(result.current[2]).toBe(true);
    });

    it("宽窗口展开不算浮着，Esc 不动它", () => {
      mockMatchMedia(false);
      window.localStorage.setItem(SIDEBAR_KEY, "1");
      const { result } = renderHook(() => useSidebarCollapsed());
      expect(result.current[0]).toBe(true);
      act(() => result.current[1]());
      expect(result.current[0]).toBe(false);
      expect(result.current[2]).toBe(false);
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      });
      expect(result.current[0]).toBe(false);
    });

    it("Esc 从 input 上按下来时不收，从 textarea 上按下照收", () => {
      mockMatchMedia(true);
      const { result } = renderHook(() => useSidebarCollapsed());
      act(() => result.current[1]());
      const input = document.createElement("input");
      const removeInput = (): void => input.remove();
      document.body.append(input);
      document.addEventListener("keydown", removeInput);
      act(() => {
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      document.removeEventListener("keydown", removeInput);
      expect(result.current[2]).toBe(true);
      const textarea = document.createElement("textarea");
      document.body.append(textarea);
      act(() => {
        textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      textarea.remove();
      expect(result.current[2]).toBe(false);
    });

    it("浮着时窗口拉到 1400 以上就不再浮着", () => {
      const media = mockMatchMedia(true);
      const { result } = renderHook(() => useSidebarCollapsed());
      act(() => result.current[1]());
      expect(result.current[2]).toBe(true);
      act(() => media.fire(false));
      expect(result.current[2]).toBe(false);
      expect(result.current[0]).toBe(false);
    });

    it("临时展开不写 localStorage", () => {
      mockMatchMedia(true);
      window.localStorage.setItem(SIDEBAR_KEY, "0");
      const { result } = renderHook(() => useSidebarCollapsed());
      act(() => result.current[1]());
      expect(result.current[0]).toBe(false);
      expect(result.current[2]).toBe(true);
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
