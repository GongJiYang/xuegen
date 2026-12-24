export type SourceKind = "deepseek" | "openai" | "anthropic" | "gateway";
export type SourceApi = "openai-completions" | "anthropic-messages";
export type TestState = "ok" | "auth" | "unreachable" | "error" | "untested";

export interface SourcePreset {
  kind: SourceKind;
  label: string;
  baseUrl: string;
  api: SourceApi;
}

export const SOURCE_PRESETS: readonly SourcePreset[] = [
  {
    kind: "deepseek",
    label: "DeepSeek 官方",
    baseUrl: "https://api.deepseek.com/v1",
    api: "openai-completions",
  },
  { kind: "openai", label: "OpenAI 兼容", baseUrl: "", api: "openai-completions" },
  { kind: "anthropic", label: "Anthropic", baseUrl: "", api: "anthropic-messages" },
  {
    kind: "gateway",
    label: "本机网关",
    baseUrl: "http://127.0.0.1:7864/v1",
    api: "openai-completions",
  },
];

export const DEFAULT_SOURCE_NAMES: Record<string, string> = {
  opendesign: "OpenDesign",
  deepseek: "DeepSeek 官方",
  minimax: "MiniMax",
  workbuddy: "WorkBuddy 网关",
  anthropic: "Claude",
  openai: "OpenAI",
};

export interface SourceModel {
  id: string;
  name?: string;
}

export interface SourceMeta {
  name: string;
  kind: SourceKind;
  test: TestState;
  testedAt?: string;
  ms?: number;
}

export interface SourceRow {
  id: string;
  name: string;
  kind: SourceKind;
  baseUrl: string;
  keyTail: string;
  keyStored: "keychain" | "plain" | "none";
  test: TestState;
  testedAt?: string;
  ms?: number;
  models: SourceModel[];
}

export interface SourceDraft {
  id?: string;
  name: string;
  kind: SourceKind;
  baseUrl: string;
  apiKey?: string;
  models: SourceModel[];
}

export interface ProbeResult {
  state: TestState;
  ms?: number;
  models: string[];
}

export interface KeysOverview {
  available: boolean;
  sources: SourceRow[];
  tavilyTail: string;
  exaTail: string;
  plainCount: number;
}

export type KeysRequest =
  | { kind: "keys.overview" }
  | { kind: "keys.test"; id?: string; source: { kind: SourceKind; baseUrl: string; apiKey?: string } }
  | { kind: "keys.save"; draft: SourceDraft; test?: ProbeResult }
  | { kind: "keys.remove"; id: string }
  | { kind: "keys.migrate" }
  | { kind: "keys.tavily"; apiKey: string | null }
  | { kind: "keys.exa"; apiKey: string | null };

export interface KeysResponseMap {
  "keys.overview": KeysOverview;
  "keys.test": ProbeResult;
  "keys.save": KeysOverview;
  "keys.remove": KeysOverview;
  "keys.migrate": { moved: string[]; overview: KeysOverview };
  "keys.tavily": KeysOverview;
  "keys.exa": KeysOverview;
}

export interface SetKeysMessage {
  type: "set-keys";
  env: Record<string, string>;
}

export const SOURCE_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const KEY_ENV_RE = /^XUEGEN_KEY_[A-Z0-9_]+_API_KEY$/;

const SOURCE_KINDS: readonly SourceKind[] = ["deepseek", "openai", "anthropic", "gateway"];
const TEST_STATES: readonly TestState[] = ["ok", "auth", "unreachable", "error", "untested"];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isStringLength(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max;
}

function isSourceKind(value: unknown): value is SourceKind {
  return typeof value === "string" && SOURCE_KINDS.some((kind) => kind === value);
}

function isTestState(value: unknown): value is TestState {
  return typeof value === "string" && TEST_STATES.some((state) => state === value);
}

function isSourceId(value: unknown): value is string {
  return typeof value === "string" && SOURCE_ID_RE.test(value);
}

function isSourceModels(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > 200) return false;
  return value.every(
    (item) =>
      isPlainRecord(item) &&
      isStringLength(item.id, 1, 200) &&
      (item.name === undefined || isStringLength(item.name, 0, 200)),
  );
}

function isProbeResult(value: unknown): boolean {
  if (!isPlainRecord(value)) return false;
  if (!isTestState(value.state)) return false;
  if (!Array.isArray(value.models) || value.models.length > 200) return false;
  if (!value.models.every((item) => typeof item === "string")) return false;
  if (
    value.ms !== undefined &&
    (typeof value.ms !== "number" || !Number.isFinite(value.ms) || value.ms < 0)
  ) {
    return false;
  }
  return true;
}

function isSourceInput(value: unknown): boolean {
  if (!isPlainRecord(value)) return false;
  if (!isSourceKind(value.kind)) return false;
  if (!isStringLength(value.baseUrl, 0, 512)) return false;
  if (value.apiKey !== undefined && !isStringLength(value.apiKey, 1, 512)) return false;
  return true;
}

function isSourceDraft(value: unknown): boolean {
  if (!isPlainRecord(value)) return false;
  if (value.id !== undefined && !isSourceId(value.id)) return false;
  if (!isStringLength(value.name, 1, 80)) return false;
  if (!isSourceKind(value.kind)) return false;
  if (!isStringLength(value.baseUrl, 0, 512)) return false;
  if (value.apiKey !== undefined && !isStringLength(value.apiKey, 1, 512)) return false;
  return isSourceModels(value.models);
}

export function isKeysRequest(value: Record<string, unknown>): boolean {
  if (!isPlainRecord(value)) return false;
  switch (value.kind) {
    case "keys.overview":
    case "keys.migrate":
      return true;
    case "keys.test":
      if (value.id !== undefined && !isSourceId(value.id)) return false;
      return isSourceInput(value.source);
    case "keys.save":
      if (!isSourceDraft(value.draft)) return false;
      return value.test === undefined || isProbeResult(value.test);
    case "keys.remove":
      return isSourceId(value.id);
    case "keys.tavily":
    case "keys.exa":
      return value.apiKey === null || isStringLength(value.apiKey, 1, 512);
    default:
      return false;
  }
}

export function isSetKeysMessage(value: unknown): value is SetKeysMessage {
  if (!isPlainRecord(value)) return false;
  if (value.type !== "set-keys") return false;
  if (!isPlainRecord(value.env)) return false;
  return Object.entries(value.env).every(
    ([key, item]) => KEY_ENV_RE.test(key) && typeof item === "string",
  );
}
