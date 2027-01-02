import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { startNoteEdit, stopNoteEdit, useNoteEditing } from "./note-edit-store.js";

afterEach(() => {
  stopNoteEdit();
});

describe("note-edit-store", () => {
  it("同一时间最多一张，给了 id 只在正是它时才停", () => {
    const first = renderHook(() => useNoteEditing("a"));
    const second = renderHook(() => useNoteEditing("b"));
    expect(first.result.current).toBe(false);
    act(() => startNoteEdit("a"));
    expect(first.result.current).toBe(true);
    expect(second.result.current).toBe(false);
    act(() => startNoteEdit("b"));
    expect(first.result.current).toBe(false);
    expect(second.result.current).toBe(true);
    act(() => stopNoteEdit("a"));
    expect(second.result.current).toBe(true);
    act(() => stopNoteEdit("b"));
    expect(second.result.current).toBe(false);
  });

  it("开始或结束改字时只有相关的那张卡重渲染", () => {
    let firstRenders = 0;
    let secondRenders = 0;
    const first = renderHook(() => {
      firstRenders += 1;
      return useNoteEditing("a");
    });
    const second = renderHook(() => {
      secondRenders += 1;
      return useNoteEditing("b");
    });
    firstRenders = 0;
    secondRenders = 0;
    act(() => startNoteEdit("a"));
    expect(firstRenders).toBe(1);
    expect(secondRenders).toBe(0);
    firstRenders = 0;
    secondRenders = 0;
    act(() => startNoteEdit("b"));
    expect(firstRenders).toBe(1);
    expect(secondRenders).toBe(1);
    firstRenders = 0;
    secondRenders = 0;
    act(() => stopNoteEdit());
    expect(firstRenders).toBe(0);
    expect(secondRenders).toBe(1);
    expect(first.result.current).toBe(false);
    expect(second.result.current).toBe(false);
  });
});
