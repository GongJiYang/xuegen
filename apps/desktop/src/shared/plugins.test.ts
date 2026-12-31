import { describe, expect, it } from "vitest";
import {
  PLUGINS,
  allCanvasPluginsOff,
  canvasPluginOn,
  clearCanvasPlugins,
} from "./plugins.js";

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
    expect(canvasPluginOn(undefined, "teach")).toBe(true);
    expect(canvasPluginOn({}, "ask")).toBe(true);
    expect(canvasPluginOn({ teach: false }, "teach")).toBe(false);
    expect(canvasPluginOn({ teach: true, ask: false }, "ask")).toBe(false);
    expect(canvasPluginOn({ teach: true, ask: false }, "teach")).toBe(true);
    expect(canvasPluginOn({ unknown: false }, "find")).toBe(true);
  });

  it("课程进度默认看画布：科目画布开、自己建的关，写过 false 就关", () => {
    expect(canvasPluginOn(undefined, "course")).toBe(false);
    expect(canvasPluginOn({}, "course")).toBe(false);
    expect(canvasPluginOn(undefined, "course", false)).toBe(false);
    expect(canvasPluginOn(undefined, "course", true)).toBe(true);
    expect(canvasPluginOn({}, "course", true)).toBe(true);
    expect(canvasPluginOn({ course: false }, "course", true)).toBe(false);
    expect(canvasPluginOn({ course: false }, "course", false)).toBe(false);
    expect(canvasPluginOn({ course: true }, "course", false)).toBe(true);
  });

  it("另外四个在两种画布上默认都是开，不随 home 改", () => {
    for (const id of ["teach", "ask", "link", "find"] as const) {
      expect(canvasPluginOn(undefined, id, true)).toBe(true);
      expect(canvasPluginOn(undefined, id, false)).toBe(true);
    }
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
