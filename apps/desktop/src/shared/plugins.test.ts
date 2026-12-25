import { describe, expect, it } from "vitest";
import {
  PLUGINS,
  allCanvasPluginsOff,
  canvasPluginOn,
  clearCanvasPlugins,
} from "./plugins.js";

describe("canvas plugins registry", () => {
  it("按固定顺序和文案登记四个插件，默认都开", () => {
    expect(PLUGINS).toEqual([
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

  it("allCanvasPluginsOff 四个都关", () => {
    expect(allCanvasPluginsOff()).toEqual({ teach: false, ask: false, link: false, find: false });
  });

  it("clearCanvasPlugins 只把已知 id 且有选择的置 null", () => {
    expect(clearCanvasPlugins(undefined)).toEqual({});
    expect(clearCanvasPlugins({})).toEqual({});
    expect(clearCanvasPlugins({ teach: false, future: true })).toEqual({ teach: null });
    expect(clearCanvasPlugins({ teach: true, ask: false, link: false, find: true })).toEqual({
      teach: null,
      ask: null,
      link: null,
      find: null,
    });
  });
});
