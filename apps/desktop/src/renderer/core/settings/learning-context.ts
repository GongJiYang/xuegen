import { createContext, createElement, useCallback, useContext, useMemo, type ReactNode } from "react";
import { DEFAULTS } from "@shared/learning-flow/learning-options.js";
import {
  normalizeLearning,
  type LearningKey,
  type LearningSettings,
  type LearningValueMap,
} from "@shared/learning-flow/settings.js";
import type { SettingsPatch } from "./use-settings.js";

export interface LearningContextValue {
  settings: LearningSettings;
  set(key: LearningKey, value: LearningValueMap[LearningKey]): void;
  clear(): void;
}

export const LearningContext = createContext<LearningContextValue>({
  settings: {},
  set: () => undefined,
  clear: () => undefined,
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
  const clear = useCallback((): void => {
    update({ learning: {} });
  }, [update]);
  const value = useMemo(() => ({ settings, set, clear }), [settings, set, clear]);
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
  const { settings, set, clear } = useContext(LearningContext);
  const reset = useCallback(
    (key: LearningKey): void => {
      set(key, DEFAULTS[key]);
    },
    [set],
  );
  const resetAll = useCallback((): void => {
    clear();
  }, [clear]);
  return { settings, set, reset, resetAll };
}
