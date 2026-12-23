// 侧栏当前页：旧存档里的 "cards" 要当成 "routine"。
import { afterEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { NAV_PAGE_KEY, useNavPage } from "./use-nav-page.js";

afterEach(() => {
  window.localStorage.clear();
});

describe("useNavPage", () => {
  it("旧存档里的 cards 读成 routine", () => {
    window.localStorage.setItem(NAV_PAGE_KEY, "cards");
    const { result } = renderHook(() => useNavPage());
    expect(result.current[0]).toBe("routine");
  });

  it("切换页面写进 localStorage", () => {
    const { result } = renderHook(() => useNavPage());
    act(() => result.current[1]("routine"));
    expect(window.localStorage.getItem(NAV_PAGE_KEY)).toBe("routine");
  });

  it("存的 map 读回来还是 map", () => {
    window.localStorage.setItem(NAV_PAGE_KEY, "map");
    const { result } = renderHook(() => useNavPage());
    expect(result.current[0]).toBe("map");
  });

  it("流程与设定页读回来是 learning", () => {
    window.localStorage.setItem(NAV_PAGE_KEY, "learning");
    const { result } = renderHook(() => useNavPage());
    expect(result.current[0]).toBe("learning");
  });

  it("画布页读回来是 canvas", () => {
    window.localStorage.setItem(NAV_PAGE_KEY, "canvas");
    const { result } = renderHook(() => useNavPage());
    expect(result.current[0]).toBe("canvas");
  });

  it("坏存档回到会话页", () => {
    window.localStorage.setItem(NAV_PAGE_KEY, "not-a-page");
    const { result } = renderHook(() => useNavPage());
    expect(result.current[0]).toBe("session");
  });
});
