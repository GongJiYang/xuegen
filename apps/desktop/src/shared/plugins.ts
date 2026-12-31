import { CANVAS_TYPES, isCanvasType, type CanvasType } from "./canvas-types.js";

export type PluginSurface = "canvas";
export type CanvasPluginId = "course" | "teach" | "ask" | "link" | "find";
export interface PluginInfo {
  id: CanvasPluginId;
  surface: PluginSurface;
  name: string;
  description: string;
  defaultOn: boolean;
}
export const PLUGINS: readonly PluginInfo[] = [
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
];
export type CanvasPluginChoices = Readonly<Record<string, boolean>>;

function pluginDefault(id: CanvasPluginId, home: boolean): boolean {
  if (id === "course") return home;
  const info = PLUGINS.find((item) => item.id === id);
  return info?.defaultOn ?? true;
}

export function canvasPluginOn(
  xuegen: {
    plugins?: CanvasPluginChoices | undefined;
    home?: boolean | undefined;
    type?: CanvasType | undefined;
  },
  id: CanvasPluginId,
): boolean {
  const choices = xuegen.plugins;
  if (choices !== undefined && Object.hasOwn(choices, id)) {
    const value = choices[id];
    if (typeof value === "boolean") return value;
  }
  if (isCanvasType(xuegen.type)) {
    const info = CANVAS_TYPES.find((item) => item.id === xuegen.type);
    return info?.pluginDefault(id) ?? true;
  }
  return pluginDefault(id, xuegen.home === true);
}

export function allCanvasPluginsOff(): Record<CanvasPluginId, boolean> {
  const out: Partial<Record<CanvasPluginId, boolean>> = {};
  for (const plugin of PLUGINS) out[plugin.id] = false;
  return out as Record<CanvasPluginId, boolean>;
}

export function clearCanvasPlugins(
  choices: CanvasPluginChoices | undefined,
): Record<string, null> {
  const out: Record<string, null> = {};
  if (choices === undefined) return out;
  for (const plugin of PLUGINS) {
    if (Object.hasOwn(choices, plugin.id)) out[plugin.id] = null;
  }
  return out;
}
