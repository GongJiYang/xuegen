import {
  DEFAULTS,
  LEARNING_OPTIONS,
  type LearningKey,
  type LearningOptionDef,
  type LearningPromptRole,
  type LearningSettings,
  type LearningValueMap,
} from "./learning-options.js";

export {
  LEARNING_OPTIONS,
  type LearningChoiceDef,
  type LearningChoiceOption,
  type LearningKey,
  type LearningOptionDef,
  type LearningPagesDef,
  type LearningPromptRole,
  type LearningRole,
  type LearningSettings,
  type LearningToggleDef,
  type LearningValueMap,
} from "./learning-options.js";

const PROMPT_HEADER = "用户的学习设定（优先于技能里的默认做法；用户当场说的、这一科的「讲解偏好」更优先）：";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeLearning(value: unknown): LearningSettings {
  if (!isRecord(value)) return {};
  const result: Record<string, string | number | boolean> = {};
  for (const option of LEARNING_OPTIONS) {
    const raw = value[option.key];
    if (raw === undefined) continue;
    if (option.kind === "choice") {
      if (typeof raw !== "string" || raw === option.default) continue;
      if (!option.options.some((item) => item.value === raw)) continue;
      result[option.key] = raw;
    } else if (option.kind === "toggle") {
      if (typeof raw !== "boolean" || raw === option.default) continue;
      result[option.key] = raw;
    } else {
      if (typeof raw !== "number" || !Number.isInteger(raw)) continue;
      if (raw < option.min || raw > option.max || raw === option.default) continue;
      result[option.key] = raw;
    }
  }
  return result as LearningSettings;
}

export function learningValue<K extends LearningKey>(
  settings: LearningSettings,
  key: K,
): LearningValueMap[K] {
  const stored = settings[key];
  return stored !== undefined ? stored : DEFAULTS[key];
}

function sayOf(option: LearningOptionDef, value: string | number | boolean): string | null {
  if (option.kind === "choice") {
    if (typeof value !== "string" || value === option.default) return null;
    return option.options.find((item) => item.value === value)?.say ?? null;
  }
  if (option.kind === "toggle") {
    if (typeof value !== "boolean" || value === option.default) return null;
    return option.say ?? null;
  }
  if (typeof value !== "number" || value === option.default) return null;
  return option.say(value);
}

function promptOf(settings: LearningSettings, keep: (option: LearningOptionDef) => boolean): string | null {
  const lines: string[] = [];
  for (const option of LEARNING_OPTIONS) {
    if (!keep(option)) continue;
    if (option.key === "weeklyCount" && !learningValue(settings, "weekly")) continue;
    const say = sayOf(option, learningValue(settings, option.key));
    if (say !== null && say !== "") lines.push(`- ${say}`);
  }
  if (lines.length === 0) return null;
  return `${PROMPT_HEADER}\n${lines.join("\n")}`;
}

export function learningPrompt(
  settings: LearningSettings,
  roleKind: LearningPromptRole,
): string | null {
  if (roleKind === "domain") return null;
  return promptOf(settings, (option) => option.roles.includes(roleKind));
}

export function learningPromptKeys(
  settings: LearningSettings,
  keys: readonly LearningKey[],
): string | null {
  const wanted = new Set(keys);
  return promptOf(settings, (option) => wanted.has(option.key));
}

export function learningPreview(settings: LearningSettings): string | null {
  return promptOf(settings, () => true);
}
