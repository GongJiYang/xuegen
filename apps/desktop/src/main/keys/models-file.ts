import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  SOURCE_PRESETS,
  type SourceApi,
  type SourceDraft,
  type SourceKind,
} from "../../shared/model-sources.js";
import { keyEnvName } from "./key-store.js";

export interface ModelsJson {
  providers?: Record<string, ProviderEntry>;
  [key: string]: unknown;
}

export interface ProviderEntry {
  baseUrl?: string;
  api?: string;
  apiKey?: string;
  models?: Array<{ id: string; name?: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export const MODELS_FILE = "models.json";

const backedUpHomes = new Set<string>();

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function backupStamp(date: Date): string {
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${day}-${time}`;
}

function presetApi(kind: SourceKind): SourceApi {
  const preset = SOURCE_PRESETS.find((item) => item.kind === kind);
  return preset ? preset.api : "openai-completions";
}

function hostnameOf(baseUrl: string | undefined): string {
  if (!baseUrl) return "";
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return "";
  }
}

export function readModelsJson(home: string): ModelsJson {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(home, MODELS_FILE), "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { providers: {} };
    const data = parsed as ModelsJson;
    const providers = data.providers;
    if (!providers || typeof providers !== "object" || Array.isArray(providers)) {
      return { ...data, providers: {} };
    }
    return data;
  } catch {
    return { providers: {} };
  }
}

export function writeModelsJson(home: string, data: ModelsJson): void {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const target = join(home, MODELS_FILE);
  if (existsSync(target) && !backedUpHomes.has(target)) {
    const backup = `${target}.bak-keys-${backupStamp(new Date())}`;
    const mode = statSync(target).mode & 0o777;
    copyFileSync(target, backup);
    chmodSync(backup, mode);
    backedUpHomes.add(target);
  }
  const temp = `${target}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, target);
}

export function keyMarker(id: string): string {
  return `$${keyEnvName(id)}`;
}

export function isKeyMarker(id: string, apiKey: string | undefined): boolean {
  return apiKey === keyMarker(id);
}

const RESERVED_SOURCE_IDS = ["exa", "tavily"];

export function slugId(name: string, taken: readonly string[]): string {
  const cleaned = name
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  const base = cleaned || "source";
  const used = new Set([...taken, ...RESERVED_SOURCE_IDS]);
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

export function inferKind(entry: ProviderEntry, id?: string): SourceKind {
  if (entry.api === "anthropic-messages") return "anthropic";
  if (!entry.baseUrl) {
    if (id === "deepseek") return "deepseek";
    if (id === "anthropic") return "anthropic";
    return "openai";
  }
  const hostname = hostnameOf(entry.baseUrl);
  if (hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]") {
    return "gateway";
  }
  if (hostname === "api.deepseek.com") return "deepseek";
  return "openai";
}

export function upsertProvider(data: ModelsJson, id: string, draft: SourceDraft): ModelsJson {
  const providers = data.providers ?? {};
  const previous = providers[id] ?? {};
  const previousModels = Array.isArray(previous.models) ? previous.models : [];
  const models = draft.models.map((model) => {
    const old = previousModels.find((item) => item && item.id === model.id);
    const merged: { id: string; name?: string; [key: string]: unknown } = {
      ...old,
      id: model.id,
    };
    if (model.name) merged.name = model.name;
    return merged;
  });
  const next: ProviderEntry = {
    ...previous,
    baseUrl: draft.baseUrl,
    api: presetApi(draft.kind),
    apiKey: keyMarker(id),
    models,
  };
  return { ...data, providers: { ...providers, [id]: next } };
}

export function removeProvider(data: ModelsJson, id: string): ModelsJson {
  const providers = { ...(data.providers ?? {}) };
  delete providers[id];
  return { ...data, providers };
}
