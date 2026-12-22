import { createContext, useContext } from "react";
import type { LearningSettings } from "@shared/learning-flow/settings.js";

export const LearningContext = createContext<LearningSettings>({});

export function useLearning(): LearningSettings {
  return useContext(LearningContext);
}
