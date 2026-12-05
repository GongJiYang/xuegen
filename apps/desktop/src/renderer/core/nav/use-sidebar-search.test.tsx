// useSidebarSearch：⌘K / Ctrl+K 开合搜索，侧栏收起时先展开再开。
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSidebarSearch } from "./use-sidebar-search.js";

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
