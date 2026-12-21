import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { PaneTarget } from "./stack.js";
import { useStack } from "./use-stack.js";

const term = (name: string): PaneTarget => ({ kind: "term", term: name, subject: null });
const card = (n: number): PaneTarget => ({ kind: "card", n });

describe("useStack — 叠放列状态", () => {
  it("从正文打开第一列，activeLinks 记下来源链接", () => {
    const { result } = renderHook(() => useStack("s1"));
    expect(result.current.panes).toEqual([]);
    act(() => result.current.open(term("空积"), -1, "p:1"));
    expect(result.current.panes.map((pane) => pane.key)).toEqual(["term::空积"]);
    expect([...result.current.activeLinks]).toEqual(["p:1"]);
  });

  it("再开一列时保留上一列，activeLinks 收集所有非空来源", () => {
    const { result } = renderHook(() => useStack("s1"));
    act(() => result.current.open(term("空积"), -1, "p:1"));
    act(() => result.current.open(term("单位元"), 0, "t:unit"));
    expect(result.current.panes.map((pane) => pane.key)).toEqual(["term::空积", "term::单位元"]);
    expect([...result.current.activeLinks].sort()).toEqual(["p:1", "t:unit"]);
  });

  it("第 0 列换一个链接会替换右边的列", () => {
    const { result } = renderHook(() => useStack("s1"));
    act(() => result.current.open(term("空积"), -1, null));
    act(() => result.current.open(term("单位元"), 0, "t:unit"));
    act(() => result.current.open(card(3), 0, "c:3"));
    expect(result.current.panes.map((pane) => pane.key)).toEqual(["term::空积", "card:3"]);
    expect([...result.current.activeLinks]).toEqual(["c:3"]);
  });

  it("close 关掉这一列和右边，closeAll 清空", () => {
    const { result } = renderHook(() => useStack("s1"));
    act(() => result.current.open(term("甲"), -1, null));
    act(() => result.current.open(term("乙"), 0, "a"));
    act(() => result.current.open(term("丙"), 1, "b"));
    act(() => result.current.close(1));
    expect(result.current.panes.map((pane) => pane.key)).toEqual(["term::甲"]);
    expect([...result.current.activeLinks]).toEqual([]);
    act(() => result.current.open(term("乙"), 0, "a"));
    act(() => result.current.closeAll());
    expect(result.current.panes).toEqual([]);
    expect(result.current.activeLinks.size).toBe(0);
  });

  it("sessionKey 变了清空原来的列", () => {
    const { result, rerender } = renderHook(({ key }: { key: string | null }) => useStack(key), {
      initialProps: { key: "s1" as string | null },
    });
    act(() => result.current.open(term("空积"), -1, "p:1"));
    rerender({ key: "s2" });
    expect(result.current.panes).toEqual([]);
    expect(result.current.activeLinks.size).toBe(0);
  });

  it("空来源不计入 activeLinks", () => {
    const { result } = renderHook(() => useStack(null));
    act(() => result.current.open(term("空积"), -1, null));
    expect(result.current.panes).toHaveLength(1);
    expect(result.current.activeLinks.size).toBe(0);
  });
});
