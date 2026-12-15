import {
  SOURCE_PRESETS,
  type KeysOverview,
  type ProbeResult,
  type SourceKind,
  type SourcePreset,
  type SourceRow,
} from "@shared/model-sources.js";
import { keysStrings } from "./strings.js";

export function hostOf(baseUrl: string): string {
  if (baseUrl === "") return keysStrings.builtinUrl;
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

function keyPart(row: SourceRow): string {
  if (row.keyStored === "none" || (row.keyTail === "" && row.keyStored !== "keychain")) {
    return keysStrings.noKey;
  }
  if (row.keyStored === "keychain" && row.keyTail === "") {
    return "密钥 ••••";
  }
  return `密钥 ••••${row.keyTail}${row.keyStored === "plain" ? keysStrings.keyPlain : ""}`;
}

function stateText(row: SourceRow): string {
  if (row.test === "unreachable" && row.kind === "gateway") return keysStrings.unreachableGateway;
  return keysStrings.state[row.test];
}

function modelsText(row: SourceRow): string | null {
  if (row.test === "ok" && row.models.length > 0) return keysStrings.models(row.models.length);
  return null;
}

function toneOf(test: SourceRow["test"]): "ok" | "bad" | "dim" {
  if (test === "ok") return "ok";
  if (test === "untested") return "dim";
  return "bad";
}

export function rowParts(row: SourceRow): {
  lead: string;
  state: string;
  tone: "ok" | "bad" | "dim";
  tail: string;
} {
  const lead = `${hostOf(row.baseUrl)} · ${keyPart(row)} · `;
  const state = stateText(row);
  const models = modelsText(row);
  return {
    lead,
    state,
    tone: toneOf(row.test),
    tail: models === null ? "" : ` · ${models}`,
  };
}

export function rowMeta(row: SourceRow): string {
  const parts = [hostOf(row.baseUrl), keyPart(row), stateText(row)];
  const models = modelsText(row);
  if (models !== null) parts.push(models);
  return parts.join(" · ");
}

export function probeLine(result: ProbeResult): string {
  if (result.state === "untested") return "";
  if (result.state === "ok") {
    if (result.models.length === 0) return keysStrings.probeOkEmpty;
    return keysStrings.probeOk(
      Math.max(0.1, (result.ms ?? 0) / 1000).toFixed(1),
      result.models.length,
    );
  }
  if (result.state === "auth") return keysStrings.probeAuth;
  if (result.state === "unreachable") return keysStrings.probeUnreachable;
  return keysStrings.probeError;
}

export function presetOf(kind: SourceKind): SourcePreset {
  const found =
    SOURCE_PRESETS.find((preset) => preset.kind === kind) ??
    SOURCE_PRESETS.find((preset) => preset.kind === "openai");
  if (found === undefined) throw new Error("missing openai preset");
  return found;
}

export function sourceLabels(overview: KeysOverview | null): Record<string, string> {
  if (overview === null) return {};
  const labels: Record<string, string> = {};
  for (const row of overview.sources) labels[row.id] = row.name;
  return labels;
}

export function unreachableIds(overview: KeysOverview | null): Set<string> {
  const ids = new Set<string>();
  if (overview === null) return ids;
  for (const row of overview.sources) {
    if (row.test === "unreachable" || row.test === "auth") ids.add(row.id);
  }
  return ids;
}

export function removePrompt(
  row: SourceRow,
  current: { provider: string; id: string } | null,
  models: { provider: string; id: string; name: string }[],
): {
  text: string;
  yes: string;
  switchTo: { provider: string; id: string } | null;
} {
  if (current === null || current.provider !== row.id) {
    return { text: keysStrings.removeAsk(row.name), yes: keysStrings.removeYes, switchTo: null };
  }
  const alt = models.find((model) => model.provider !== row.id);
  if (alt === undefined) {
    return { text: keysStrings.removeLast(row.name), yes: keysStrings.removeYes, switchTo: null };
  }
  return {
    text: keysStrings.removeSwitch(row.name, alt.name),
    yes: keysStrings.removeSwitchYes,
    switchTo: { provider: alt.provider, id: alt.id },
  };
}
