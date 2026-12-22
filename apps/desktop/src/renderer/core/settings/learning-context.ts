import { createContext, createElement, useCallback, useContext, useMemo, type ReactNode } from "react";
import { DEFAULTS } from "@shared/learning-flow/learning-options.js";
import {
  LEARNING_OPTIONS,
  normalizeLearning,
  type LearningKey,
  type LearningSettings,
  type LearningValueMap,
} from "@shared/learning-flow/settings.js";
import type { SettingsPatch } from "./use-settings.js";

export interface LearningContextValue {
  settings: LearningSettings;
  set(key: LearningKey, value: LearningValueMap[LearningKey]): void;
}

export const LearningContext = createContext<LearningContextValue>({
  settings: {},
  set: () => undefined,
});

export function LearningProvider({
  settings,
  update,
  children,
}: {
  settings: LearningSettings;
  update(patch: SettingsPatch): void;
  children: ReactNode;
}): ReactNode {
  const set = useCallback(
    (key: LearningKey, value: LearningValueMap[LearningKey]): void => {
      update((current) => ({ learning: normalizeLearning({ ...current.learning, [key]: value }) }));
    },
    [update],
  );
  const value = useMemo(() => ({ settings, set }), [settings, set]);
  return createElement(LearningContext.Provider, { value }, children);
}

export function useLearning(): LearningSettings {
  return useContext(LearningContext).settings;
}

export interface LearningControl {
  settings: LearningSettings;
  set(key: LearningKey, value: LearningValueMap[LearningKey]): void;
  reset(key: LearningKey): void;
  resetAll(): void;
}

export function useLearningControl(): LearningControl {
  const { settings, set } = useContext(LearningContext);
  const reset = useCallback(
    (key: LearningKey): void => {
      set(key, DEFAULTS[key]);
    },
    [set],
  );
  const resetAll = useCallback((): void => {
    for (const option of LEARNING_OPTIONS) set(option.key, DEFAULTS[option.key]);
  }, [set]);
  return { settings, set, reset, resetAll };
}
