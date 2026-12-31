import { describe, expect, it } from "vitest";
import {
  PLUGINS,
  allCanvasPluginsOff,
  canvasPluginOn,
  clearCanvasPlugins,
} from "./plugins.js";
import type { CanvasType } from "./canvas-types.js";

describe("canvas plugins registry", () => {
  it("按固定顺序和文案登记五个插件，课程进度排第一", () => {
    expect(PLUGINS).toEqual([
      {
        id: "course",
        surface: "canvas",
        name: "课程进度",
        description: "顶上一行：下一节是哪节，点了就学",
        defaultOn: false,
      },
      {
        id: "teach",
        surface: "canvas",
        name: "讲课",
        description: "点资料里的小节就讲，附「想一想」",
        defaultOn: true,
      },
      {
        id: "ask",
        surface: "canvas",
        name: "提问",
        description: "底部输入框，选中一句话也能问",
        defaultOn: true,
      },
      {
        id: "link",
        surface: "canvas",
        name: "自动连线",
        description: "讲完一张，看看和前面哪张有关",
        defaultOn: true,
      },
      {
        id: "find",
        surface: "canvas",
        name: "找资料",
        description: "给一张卡找文章、论文和书",
        defaultOn: true,
      },
    ]);
  });

  it("有选择用选择，没有用默认值", () => {
    expect(canvasPluginOn({}, "teach")).toBe(true);
    expect(canvasPluginOn({ plugins: {} }, "ask")).toBe(true);
    expect(canvasPluginOn({ plugins: { teach: false } }, "teach")).toBe(false);
    expect(canvasPluginOn({ plugins: { teach: true, ask: false } }, "ask")).toBe(false);
    expect(canvasPluginOn({ plugins: { teach: true, ask: false } }, "teach")).toBe(true);
    expect(canvasPluginOn({ plugins: { unknown: false } }, "find")).toBe(true);
  });

  it("课程进度默认看画布：科目画布开、自己建的关，写过 false 就关", () => {
    expect(canvasPluginOn({}, "course")).toBe(false);
    expect(canvasPluginOn({ plugins: {} }, "course")).toBe(false);
    expect(canvasPluginOn({ home: false }, "course")).toBe(false);
    expect(canvasPluginOn({ home: true }, "course")).toBe(true);
    expect(canvasPluginOn({ plugins: {}, home: true }, "course")).toBe(true);
    expect(canvasPluginOn({ plugins: { course: false }, home: true }, "course")).toBe(false);
    expect(canvasPluginOn({ plugins: { course: false }, home: false }, "course")).toBe(false);
    expect(canvasPluginOn({ plugins: { course: true }, home: false }, "course")).toBe(true);
  });

  it("另外四个在两种画布上默认都是开，不随 home 改", () => {
    for (const id of ["teach", "ask", "link", "find"] as const) {
      expect(canvasPluginOn({ home: true }, id)).toBe(true);
      expect(canvasPluginOn({ home: false }, id)).toBe(true);
    }
  });

  it("note 没有 plugins 时五个都关，home: true 也一样", () => {
    for (const id of PLUGINS.map((plugin) => plugin.id)) {
      expect(canvasPluginOn({ type: "note" }, id), id).toBe(false);
      expect(canvasPluginOn({ type: "note", home: true }, id), id).toBe(false);
    }
  });

  it("book 没有 plugins 时五个都开，没有科目也一样", () => {
    for (const id of PLUGINS.map((plugin) => plugin.id)) {
      expect(canvasPluginOn({ type: "book" }, id), id).toBe(true);
      expect(canvasPluginOn({ type: "book", home: false }, id), id).toBe(true);
    }
  });

  it("自己拨过的开关优先于类型默认", () => {
    expect(canvasPluginOn({ type: "note", plugins: { teach: true } }, "teach")).toBe(true);
    expect(canvasPluginOn({ type: "note", plugins: { teach: true } }, "ask")).toBe(false);
    expect(canvasPluginOn({ type: "book", plugins: { course: false } }, "course")).toBe(false);
    expect(canvasPluginOn({ type: "book", plugins: { course: false } }, "teach")).toBe(true);
  });

  it("坏 type 当没有，照老默认", () => {
    expect(canvasPluginOn({ type: "别的" as CanvasType, home: true }, "course")).toBe(true);
    expect(canvasPluginOn({ type: "别的" as CanvasType, home: false }, "course")).toBe(false);
    expect(canvasPluginOn({ type: "别的" as CanvasType }, "teach")).toBe(true);
  });

  it("allCanvasPluginsOff 五个都关", () => {
    expect(allCanvasPluginsOff()).toEqual({
      course: false,
      teach: false,
      ask: false,
      link: false,
      find: false,
    });
  });

  it("allCanvasPluginsOff 的键和 PLUGINS 的 id 完全一致，值全是 false", () => {
    const off = allCanvasPluginsOff();
    expect(Object.keys(off)).toEqual(PLUGINS.map((plugin) => plugin.id));
    for (const plugin of PLUGINS) expect(off[plugin.id]).toBe(false);
  });

  it("clearCanvasPlugins 只把已知 id 且有选择的置 null", () => {
    expect(clearCanvasPlugins(undefined)).toEqual({});
    expect(clearCanvasPlugins({})).toEqual({});
    expect(clearCanvasPlugins({ teach: false, future: true })).toEqual({ teach: null });
    expect(clearCanvasPlugins({ course: false, teach: true, ask: false, link: false, find: true })).toEqual({
      course: null,
      teach: null,
      ask: null,
      link: null,
      find: null,
    });
  });
});
