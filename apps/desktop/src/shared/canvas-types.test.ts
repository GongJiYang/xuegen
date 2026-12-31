import { describe, expect, it } from "vitest";
import { CANVAS_TYPES, canvasTypeOf, isCanvasType } from "./canvas-types.js";
import { PLUGINS } from "./plugins.js";

describe("canvas-types", () => {
  it("登记两种类型、名字和说明，顺序固定", () => {
    expect(CANVAS_TYPES.map((item) => ({ id: item.id, name: item.name, description: item.description }))).toEqual([
      { id: "note", name: "画布笔记", description: "空白画布，自己写" },
      { id: "book", name: "书籍学习", description: "放一本书，学根跟着讲" },
    ]);
  });

  it("pluginDefault 按规则算：note 全关、book 全开，不列插件名", () => {
    const note = CANVAS_TYPES.find((item) => item.id === "note");
    const book = CANVAS_TYPES.find((item) => item.id === "book");
    for (const plugin of PLUGINS) {
      expect(note?.pluginDefault(plugin.id), `note ${plugin.id}`).toBe(false);
      expect(book?.pluginDefault(plugin.id), `book ${plugin.id}`).toBe(true);
    }
    for (const id of ["future", "another"] as const) {
      expect(note?.pluginDefault(id as never)).toBe(false);
      expect(book?.pluginDefault(id as never)).toBe(true);
    }
  });

  it("isCanvasType 只认 note 和 book", () => {
    expect(isCanvasType("note")).toBe(true);
    expect(isCanvasType("book")).toBe(true);
    for (const value of ["别的", "", null, undefined, 1, {}]) {
      expect(isCanvasType(value)).toBe(false);
    }
  });

  it("canvasTypeOf：存了类型就用存的；没存时 home 或放过资料算 book，否则 note", () => {
    expect(canvasTypeOf({ type: "note", home: true, hasMaterial: true })).toBe("note");
    expect(canvasTypeOf({ type: "book", home: false, hasMaterial: false })).toBe("book");
    expect(canvasTypeOf({ type: "别的", home: false, hasMaterial: false })).toBe("note");
    expect(canvasTypeOf({ home: true, hasMaterial: false })).toBe("book");
    expect(canvasTypeOf({ home: false, hasMaterial: true })).toBe("book");
    expect(canvasTypeOf({ home: true, hasMaterial: true })).toBe("book");
    expect(canvasTypeOf({ home: false, hasMaterial: false })).toBe("note");
    expect(canvasTypeOf({})).toBe("note");
  });
});
