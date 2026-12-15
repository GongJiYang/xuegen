import { keysStrings } from "../keys/strings.js";

/**
 * Group the composer's model menu by where each model comes from, so two
 * same-named models (official vs. a gateway) read as separate sources instead
 * of duplicate lines. Pure: the menu renders exactly what this returns.
 */

/** One section of the model menu: a source heading and its models. */
export interface ModelGroup {
  provider: string;
  label: string;
  down: boolean;
  models: { provider: string; id: string; name: string }[];
}

/** Provider id → the small heading shown in the menu. Unknown ids pass through. */
export const PROVIDER_LABELS: Record<string, string> = {
  opendesign: "OpenDesign",
  deepseek: "DeepSeek 官方",
  minimax: "MiniMax",
  anthropic: "Claude",
  openai: "OpenAI",
};

/** Drop a trailing `（<label>）` / `(<label>)`; the heading already says the source. */
function stripSourceSuffix(name: string, label: string): string {
  for (const [open, close] of [
    ["（", "）"],
    ["(", ")"],
  ] as const) {
    const suffix = `${open}${label}${close}`;
    if (name.endsWith(suffix)) {
      const stripped = name.slice(0, -suffix.length).trimEnd();
      return stripped === "" ? name : stripped;
    }
  }
  return name;
}

/**
 * Group models by provider: the current model's group first, the rest in
 * first-appearance order; order inside a group is preserved.
 */
export function groupModels(
  models: { provider: string; id: string; name: string }[],
  current: { provider: string } | null,
  labels: Record<string, string> = {},
  unreachable: ReadonlySet<string> = new Set(),
): ModelGroup[] {
  const groups: ModelGroup[] = [];
  const byProvider = new Map<string, ModelGroup>();
  for (const model of models) {
    const base = labels[model.provider] ?? PROVIDER_LABELS[model.provider] ?? model.provider;
    const down = unreachable.has(model.provider);
    const label = down ? base + keysStrings.menuUnreachable : base;
    let group = byProvider.get(model.provider);
    if (group === undefined) {
      group = { provider: model.provider, label, down, models: [] };
      byProvider.set(model.provider, group);
      groups.push(group);
    }
    group.models.push({ provider: model.provider, id: model.id, name: stripSourceSuffix(model.name, base) });
  }
  if (current !== null) {
    const index = groups.findIndex((group) => group.provider === current.provider);
    if (index > 0) {
      const [first] = groups.splice(index, 1);
      if (first) groups.unshift(first);
    }
  }
  return groups;
}
