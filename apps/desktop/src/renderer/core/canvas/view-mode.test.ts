import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  VIEW_MODE_KEYS,
  isViewModeShortcut,
  readViewMode,
  toggleViewMode,
  useViewMode,
  useViewModeShortcut,
  viewModeKey,
  writeViewMode,
} from "./view-mode.js";

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("canvas view mode store", () => {
  it("keeps lesson and page separate under their own localStorage keys, off by default", () => {
    expect(viewModeKey("lesson")).toBe("xuegen.canvas.viewMode.lesson");
    expect(viewModeKey("page")).toBe("xuegen.canvas.viewMode.page");
    expect(VIEW_MODE_KEYS.lesson).toBe("xuegen.canvas.viewMode.lesson");
    expect(readViewMode("lesson")).toBe(false);
    expect(readViewMode("page")).toBe(false);
    writeViewMode("lesson", true);
    expect(readViewMode("lesson")).toBe(true);
    expect(readViewMode("page")).toBe(false);
    expect(window.localStorage.getItem("xuegen.canvas.viewMode.lesson")).toBe("1");
    toggleViewMode("page");
    expect(readViewMode("page")).toBe(true);
    expect(readViewMode("lesson")).toBe(true);
    toggleViewMode("lesson");
    expect(readViewMode("lesson")).toBe(false);
    expect(readViewMode("page")).toBe(true);
  });

  it("treats malformed values as off and still works when storage throws", () => {
    window.localStorage.setItem("xuegen.canvas.viewMode.lesson", "maybe");
    expect(readViewMode("lesson")).toBe(false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readViewMode("lesson")).toBe(false);
    expect(() => writeViewMode("lesson", true)).not.toThrow();
    expect(readViewMode("lesson")).toBe(true);
    expect(() => toggleViewMode("lesson")).not.toThrow();
    expect(readViewMode("lesson")).toBe(false);
  });

  it("still toggles when only writing storage fails", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => null);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readViewMode("page")).toBe(false);
    expect(() => toggleViewMode("page")).not.toThrow();
    expect(readViewMode("page")).toBe(true);
    get.mockRestore();
    writeViewMode("page", false);
    expect(readViewMode("page")).toBe(false);
  });

  it("notifies subscribed components and shares the value per kind", () => {
    const { result } = renderHook(() => useViewMode("page"));
    expect(result.current).toBe(false);
    act(() => {
      toggleViewMode("page");
    });
    expect(result.current).toBe(true);
    act(() => {
      writeViewMode("page", false);
    });
    expect(result.current).toBe(false);
  });
});

describe("view mode shortcut", () => {
  it("matches command/control L without modifiers", () => {
    expect(isViewModeShortcut({ key: "l", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false })).toBe(true);
    expect(isViewModeShortcut({ key: "L", metaKey: false, ctrlKey: true, altKey: false, shiftKey: false })).toBe(true);
    expect(isViewModeShortcut({ key: "l", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false })).toBe(false);
    expect(isViewModeShortcut({ key: "l", metaKey: true, ctrlKey: false, altKey: true, shiftKey: false })).toBe(false);
    expect(isViewModeShortcut({ key: "l", metaKey: true, ctrlKey: false, altKey: false, shiftKey: true })).toBe(false);
  });

  it("toggles when enabled, works while typing, ignores dialogs, and does not intercept when disabled", () => {
    const view = renderHook(() => useViewModeShortcut("lesson", true));
    const key = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
      act(() => {
        window.dispatchEvent(event);
      });
      return event;
    };
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const toggled = key({ key: "l", metaKey: true });
    expect(toggled.defaultPrevented).toBe(true);
    expect(readViewMode("lesson")).toBe(true);
    key({ key: "l", metaKey: true });
    expect(readViewMode("lesson")).toBe(false);

    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    const blocked = key({ key: "l", metaKey: true });
    expect(blocked.defaultPrevented).toBe(false);
    expect(readViewMode("lesson")).toBe(false);
    dialog.remove();

    view.unmount();
    const disabled = renderHook(() => useViewModeShortcut("lesson", false));
    const ignored = key({ key: "l", metaKey: true });
    expect(ignored.defaultPrevented).toBe(false);
    expect(readViewMode("lesson")).toBe(false);
    disabled.unmount();
    input.remove();
  });
});
