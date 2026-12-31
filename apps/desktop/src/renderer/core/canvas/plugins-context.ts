import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import { canvasPluginOn, type CanvasPluginChoices, type CanvasPluginId } from "@shared/plugins.js";
import type { CanvasType } from "@shared/canvas-types.js";

export type CanvasPluginsValue = Readonly<Record<CanvasPluginId, boolean>>;

const DEFAULT_PLUGINS: CanvasPluginsValue = {
  course: false,
  teach: true,
  ask: true,
  link: true,
  find: true,
};

export const CanvasPluginsContext = createContext<CanvasPluginsValue>(DEFAULT_PLUGINS);

export function useCanvasPlugin(id: CanvasPluginId): boolean {
  return useContext(CanvasPluginsContext)[id];
}

export function CanvasPluginsProvider({
  plugins,
  home = false,
  type,
  children,
}: {
  plugins?: CanvasPluginChoices | undefined;
  home?: boolean | undefined;
  type?: CanvasType | undefined;
  children: ReactNode;
}): ReactNode {
  const xuegen = { plugins, home, type };
  const course = canvasPluginOn(xuegen, "course");
  const teach = canvasPluginOn(xuegen, "teach");
  const ask = canvasPluginOn(xuegen, "ask");
  const link = canvasPluginOn(xuegen, "link");
  const find = canvasPluginOn(xuegen, "find");
  const value = useMemo<CanvasPluginsValue>(
    () => ({ course, teach, ask, link, find }),
    [course, teach, ask, link, find],
  );
  return createElement(CanvasPluginsContext.Provider, { value }, children);
}
