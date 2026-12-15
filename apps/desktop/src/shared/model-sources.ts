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
  plainCount: number;
}
