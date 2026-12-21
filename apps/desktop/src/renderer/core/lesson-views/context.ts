import { createContext, useContext, useMemo } from "react";
import { compareText } from "@shared/text-order.js";
import {
  LESSON_VIEWS,
  LESSON_VIEW_KEYS,
  readLessonViewPrefs,
  type CanvasLayoutId,
  type LessonViewId,
  type LessonViewPrefs,
} from "./registry.js";

export interface LessonViewControl {
  prefs: LessonViewPrefs;
  setView(view: LessonViewId): void;
  setLayout(layout: CanvasLayoutId): void;
  setEnabled(view: LessonViewId, on: boolean): void;
}

export const LessonViewContext = createContext<LessonViewControl | null>(null);

const DEFAULT_CONTROL: LessonViewControl = {
  prefs: readLessonViewPrefs({}),
  setView: () => undefined,
  setLayout: () => undefined,
  setEnabled: () => undefined,
};

export function useLessonView(): LessonViewControl {
  return useContext(LessonViewContext) ?? DEFAULT_CONTROL;
}

export function useLessonViewControl(
  options: Readonly<Record<string, string>>,
  set: (key: string, value: string) => void,
): LessonViewControl {
  const prefs = useMemo(() => readLessonViewPrefs(options), [options]);
  const setView = (view: LessonViewId): void => {
    set(LESSON_VIEW_KEYS.view, view);
  };
  const setLayout = (layout: CanvasLayoutId): void => {
    set(LESSON_VIEW_KEYS.layout, layout);
  };
  const setEnabled = (view: LessonViewId, on: boolean): void => {
    const disableable = LESSON_VIEWS.some((entry) => entry.id === view && entry.canDisable);
    const nextOff = disableable
      ? (on ? prefs.off.filter((id) => id !== view) : [...new Set([...prefs.off, view])]).sort(compareText)
      : [...prefs.off];
    set(LESSON_VIEW_KEYS.off, nextOff.join(","));
    if (!on && prefs.view === view) set(LESSON_VIEW_KEYS.view, "chat");
  };
  return { prefs, setView, setLayout, setEnabled };
}
