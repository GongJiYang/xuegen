import type { CanvasPluginId } from "./plugins.js";

export type CanvasType = "note" | "book";

export interface CanvasTypeInfo {
  id: CanvasType;
  name: string;
  description: string;
  pluginDefault: (id: CanvasPluginId) => boolean;
}

export const CANVAS_TYPES: readonly CanvasTypeInfo[] = [
  {
    id: "note",
    name: "画布笔记",
    description: "空白画布，自己写",
    pluginDefault: () => false,
  },
  {
    id: "book",
    name: "书籍学习",
    description: "放一本书，学根跟着讲",
    pluginDefault: () => true,
  },
];

export function isCanvasType(value: unknown): value is CanvasType {
  return value === "note" || value === "book";
}

export function canvasTypeOf(input: {
  type?: unknown;
  home?: boolean | undefined;
  hasMaterial?: boolean | undefined;
}): CanvasType {
  if (isCanvasType(input.type)) return input.type;
  if (input.home === true || input.hasMaterial === true) return "book";
  return "note";
}
