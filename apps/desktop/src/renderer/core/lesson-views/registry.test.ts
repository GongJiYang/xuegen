import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  LESSON_VIEWS,
  LESSON_VIEW_KEYS,
  activeLessonView,
  lessonCanvasEntry,
  readLessonViewPrefs,
} from "./registry.js";

beforeEach(() => {
  lessonCanvasEntry.on = true;
});

afterEach(() => {
  lessonCanvasEntry.on = false;
});

describe("lesson-views registry", () => {
  it("registers chat and canvas, with only scroll ready", () => {
    expect(LESSON_VIEWS.map((view) => view.id)).toEqual(["chat", "canvas"]);
    const chat = LESSON_VIEWS.find((view) => view.id === "chat");
    const canvas = LESSON_VIEWS.find((view) => view.id === "canvas");
    expect(chat?.canDisable).toBe(false);
    expect(chat?.layouts).toEqual([]);
    expect(canvas?.canDisable).toBe(true);
    expect(canvas?.layouts.map((layout) => layout.id)).toEqual(["scroll", "board", "mindmap"]);
    expect(canvas?.layouts.map((layout) => layout.ready)).toEqual([true, false, false]);
  });

  it("keeps the skin option keys stable", () => {
    expect(LESSON_VIEW_KEYS).toEqual({
      view: "lessonView",
      layout: "lessonLayout",
      off: "lessonViewsOff",
    });
  });

  it("defaults to canvas and scroll with nothing off", () => {
    expect(readLessonViewPrefs({})).toEqual({ view: "canvas", layout: "scroll", off: [] });
  });

  it("falls back from unknown view and layout values", () => {
    expect(readLessonViewPrefs({ lessonView: "video", lessonLayout: "grid" })).toEqual({
      view: "canvas",
      layout: "scroll",
      off: [],
    });
  });

  it("falls back from unfinished board and mindmap layouts to scroll", () => {
    expect(readLessonViewPrefs({ lessonLayout: "board" }).layout).toBe("scroll");
    expect(readLessonViewPrefs({ lessonLayout: "mindmap" }).layout).toBe("scroll");
    expect(readLessonViewPrefs({ lessonLayout: "scroll" }).layout).toBe("scroll");
  });

  it("keeps only known disableable entries off and makes a disabled canvas chat", () => {
    const prefs = readLessonViewPrefs({
      lessonView: "canvas",
      lessonViewsOff: "nope,chat,canvas,canvas",
    });
    expect(prefs.off).toEqual(["canvas"]);
    expect(prefs.view).toBe("chat");
  });

  it("stays on canvas when a non-disableable chat is listed off", () => {
    const prefs = readLessonViewPrefs({ lessonView: "canvas", lessonViewsOff: "chat" });
    expect(prefs.off).toEqual([]);
    expect(prefs.view).toBe("canvas");
  });

  it("shows chat until the session has cards", () => {
    const canvas = readLessonViewPrefs({});
    expect(activeLessonView(canvas, false)).toBe("chat");
    expect(activeLessonView(canvas, true)).toBe("canvas");
    const chat = readLessonViewPrefs({ lessonView: "chat" });
    expect(activeLessonView(chat, true)).toBe("chat");
  });

  it("keeps every session on chat while the canvas entry is off", () => {
    lessonCanvasEntry.on = false;
    const canvas = readLessonViewPrefs({});
    expect(activeLessonView(canvas, true)).toBe("chat");
  });
});
