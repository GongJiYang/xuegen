import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  LessonViewContext,
  useLessonView,
  useLessonViewControl,
  type LessonViewControl,
} from "./context.js";
import { readLessonViewPrefs } from "./registry.js";

describe("lesson-views context", () => {
  it("returns the default control without a provider", () => {
    const { result } = renderHook(() => useLessonView());
    expect(result.current.prefs).toEqual(readLessonViewPrefs({}));
    expect(() => {
      result.current.setView("chat");
      result.current.setLayout("scroll");
      result.current.setEnabled("canvas", false);
    }).not.toThrow();
  });

  it("returns the provider's control inside a provider", () => {
    const control: LessonViewControl = {
      prefs: readLessonViewPrefs({ lessonView: "chat" }),
      setView: vi.fn(),
      setLayout: vi.fn(),
      setEnabled: vi.fn(),
    };
    const { result } = renderHook(() => useLessonView(), {
      wrapper: ({ children }) => (
        <LessonViewContext.Provider value={control}>{children}</LessonViewContext.Provider>
      ),
    });
    expect(result.current).toBe(control);
    expect(result.current.prefs.view).toBe("chat");
  });

  it("writes the view and canvas layout keys", () => {
    const set = vi.fn();
    const { result } = renderHook(() => useLessonViewControl({}, set));
    act(() => result.current.setView("chat"));
    expect(set).toHaveBeenCalledWith("lessonView", "chat");
    act(() => result.current.setLayout("scroll"));
    expect(set).toHaveBeenCalledWith("lessonLayout", "scroll");
  });

  it("turns canvas off and switches the current canvas view to chat", () => {
    const set = vi.fn();
    const { result } = renderHook(() => useLessonViewControl({}, set));
    act(() => result.current.setEnabled("canvas", false));
    expect(set).toHaveBeenCalledWith("lessonViewsOff", "canvas");
    expect(set).toHaveBeenCalledWith("lessonView", "chat");
  });

  it("turns canvas back on and sorts deduplicated off ids", () => {
    const set = vi.fn();
    const { result } = renderHook(() =>
      useLessonViewControl({ lessonView: "chat", lessonViewsOff: "canvas,canvas" }, set),
    );
    act(() => result.current.setEnabled("canvas", true));
    expect(set).toHaveBeenCalledWith("lessonViewsOff", "");
    expect(set).not.toHaveBeenCalledWith("lessonView", "chat");
  });

  it("leaves the view alone when another view is turned off", () => {
    const set = vi.fn();
    const { result } = renderHook(() => useLessonViewControl({ lessonView: "canvas" }, set));
    act(() => result.current.setEnabled("chat", false));
    expect(set).toHaveBeenCalledWith("lessonViewsOff", "");
    expect(set).not.toHaveBeenCalledWith("lessonView", "chat");
  });
});
