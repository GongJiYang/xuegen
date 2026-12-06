// useSidebarSearch：⌘K / Ctrl+K 开合搜索，侧栏收起时先展开再开。
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSidebarSearch } from "./use-sidebar-search.js";
import { useSidebarCollapsed } from "./use-sidebar-collapsed.js";

afterEach(() => vi.restoreAllMocks());

describe("useSidebarSearch", () => {
  it("⌘K 打开，再按关闭", () => {
    const { result } = renderHook(() => useSidebarSearch(false, vi.fn()));
    expect(result.current.open).toBe(false);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
    });
    expect(result.current.open).toBe(true);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
    });
    expect(result.current.open).toBe(false);
  });

  it("Ctrl+K 也能打开", () => {
    const { result } = renderHook(() => useSidebarSearch(false, vi.fn()));
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
    });
    expect(result.current.open).toBe(true);
  });

  it("收起状态下 ⌘K 先调展开回调，再打开搜索", () => {
    const onExpand = vi.fn();
    const { result } = renderHook(() => useSidebarSearch(true, onExpand));
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
    });
    expect(onExpand).toHaveBeenCalledTimes(1);
    expect(result.current.open).toBe(true);
  });
});

describe("useSidebarSearch + useSidebarCollapsed 窄窗", () => {
  it("窄窗收起时打开搜索，侧栏展开且搜索框打开", () => {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const query = {
      matches: true,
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

    const { result } = renderHook(() => {
      const [collapsed, toggle] = useSidebarCollapsed();
      const search = useSidebarSearch(collapsed, toggle);
      return { collapsed, search };
    });
    expect(result.current.collapsed).toBe(true);

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
    });
    expect(result.current.collapsed).toBe(false);
    expect(result.current.search.open).toBe(true);
  });
});
