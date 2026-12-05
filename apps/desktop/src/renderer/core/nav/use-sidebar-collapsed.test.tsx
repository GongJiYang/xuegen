// useSidebarCollapsed：本地记住收起状态，⌘B 切换，localStorage 出错时不影响界面。
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { SIDEBAR_KEY, useSidebarCollapsed } from "./use-sidebar-collapsed.js";

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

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
});
