import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { clearComposerNote, publishComposerNote, useComposerNote } from "./composer-note.js";
import type { ComposerNote } from "./composer-note.js";

function publish(hint: string, endCard: boolean): ComposerNote {
  let published: ComposerNote | null = null;
  act(() => {
    published = publishComposerNote(hint, endCard);
  });
  if (published === null) throw new Error("publish must return the value it stored");
  return published;
}

function clear(published: ComposerNote): void {
  act(() => {
    clearComposerNote(published);
  });
}

describe("composer-note store", () => {
  it("starts empty, publishes the hint and the end-card flag, then clears", () => {
    const { result } = renderHook(() => useComposerNote());
    expect(result.current).toBeNull();
    const published = publish("贴在第 3 节旁", false);
    expect(result.current).toEqual({ hint: "贴在第 3 节旁", endCard: false });
    clear(published);
    expect(result.current).toBeNull();
  });

  it("keeps one object while both values stay the same", () => {
    const first = publish("答学根的问题", true);
    let same: ComposerNote | null = null;
    act(() => {
      same = publishComposerNote("答学根的问题", true);
    });
    expect(same).toBe(first);
    clear(first);
  });

  it("updates when the hint or the end-card flag changes", () => {
    const { result } = renderHook(() => useComposerNote());
    const first = publish("贴在第 3 节旁", false);
    const second = publish("学根正在回答，发出后排在这条之后", false);
    expect(result.current).toBe(second);
    clear(first);
    expect(result.current).toBe(second);
    const third = publish("学根正在回答，发出后排在这条之后", true);
    expect(result.current).toBe(third);
    clear(second);
    expect(result.current).toBe(third);
    clear(third);
    expect(result.current).toBeNull();
  });
});
