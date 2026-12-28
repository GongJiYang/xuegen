import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import { canvasPluginOn, type CanvasPluginChoices, type CanvasPluginId } from "@shared/plugins.js";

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
  children,
}: {
  plugins?: CanvasPluginChoices | undefined;
  home?: boolean | undefined;
  children: ReactNode;
}): ReactNode {
  const course = canvasPluginOn(plugins, "course", home);
  const teach = canvasPluginOn(plugins, "teach");
  const ask = canvasPluginOn(plugins, "ask");
  const link = canvasPluginOn(plugins, "link");
  const find = canvasPluginOn(plugins, "find");
  const value = useMemo<CanvasPluginsValue>(
    () => ({ course, teach, ask, link, find }),
    [course, teach, ask, link, find],
  );
  return createElement(CanvasPluginsContext.Provider, { value }, children);
}
