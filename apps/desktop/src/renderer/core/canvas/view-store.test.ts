import { afterEach, describe, expect, it, vi } from "vitest";
import { canvasViewKey, readCanvasView, writeCanvasView } from "./view-store.js";
import { CANVAS_CURRENT_KEY, readCurrentCanvasId, writeCurrentCanvasId } from "./current.js";

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("canvas view store", () => {
  it("stores and reads a view per canvas id", () => {
    expect(canvasViewKey("a")).toBe("xuegen.canvas.view.a");
    expect(readCanvasView("a")).toBeNull();
    writeCanvasView("a", { x: 12, y: -4, scale: 1.5 });
    expect(readCanvasView("a")).toEqual({ x: 12, y: -4, scale: 1.5 });
    expect(readCanvasView("b")).toBeNull();
  });

  it("ignores malformed stored views and survives storage errors", () => {
    window.localStorage.setItem("xuegen.canvas.view.a", "not json");
    expect(readCanvasView("a")).toBeNull();
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 1, y: 2, scale: 0 }));
    expect(readCanvasView("a")).toBeNull();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(() => writeCanvasView("a", { x: 1, y: 2, scale: 1 })).not.toThrow();
  });
});

describe("canvas current id store", () => {
  it("stores and reads the current canvas id", () => {
    expect(readCurrentCanvasId()).toBeNull();
    writeCurrentCanvasId("2026-12-22-01");
    expect(window.localStorage.getItem(CANVAS_CURRENT_KEY)).toBe("2026-12-22-01");
    expect(readCurrentCanvasId()).toBe("2026-12-22-01");
    writeCurrentCanvasId(null);
    expect(readCurrentCanvasId()).toBeNull();
  });

  it("survives storage errors", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readCurrentCanvasId()).toBeNull();
    expect(() => writeCurrentCanvasId("a")).not.toThrow();
  });
});
