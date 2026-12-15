import {
  SOURCE_PRESETS,
  type KeysOverview,
  type SourceKind,
  type SourceRow,
} from "../../shared/model-sources.js";
import { keyTail, readKeys, type KeyCipher } from "./key-store.js";
import { inferKind, isKeyMarker, readModelsJson } from "./models-file.js";
import { readSourcesMeta } from "./sources-meta.js";
import { findPlainKeys, isPlainApiKey, readAuthFile } from "./migrate.js";

function presetBaseUrl(kind: SourceKind): string {
  const preset = SOURCE_PRESETS.find((item) => item.kind === kind);
  return preset ? preset.baseUrl : "";
}

function defaultName(id: string): string {
  return id === "deepseek" ? "DeepSeek 官方" : id;
}

export function buildOverview(home: string, cipher: KeyCipher): KeysOverview {
  const available = cipher.available();
  const keys = readKeys(home, cipher);
  const models = readModelsJson(home);
  const meta = readSourcesMeta(home);
  const auth = readAuthFile(home);
  const sources: SourceRow[] = [];

  for (const [id, entry] of Object.entries(models.providers ?? {})) {
    const info = meta[id];
    const kind = info?.kind ?? inferKind(entry);
    const row: SourceRow = {
      id,
      name: info?.name ?? defaultName(id),
      kind,
      baseUrl: entry.baseUrl ?? presetBaseUrl(kind),
      keyTail: "",
      keyStored: "none",
      test: info?.test ?? "untested",
      models: (Array.isArray(entry.models) ? entry.models : [])
        .filter((model) => model && typeof model.id === "string")
        .map((model) => ({ id: model.id, ...(model.name ? { name: model.name } : {}) })),
    };
    if (info?.testedAt !== undefined) row.testedAt = info.testedAt;
    if (info?.ms !== undefined) row.ms = info.ms;
    const authEntry = auth[id];
    const authKey =
      authEntry?.type === "api_key" && typeof authEntry.key === "string" && authEntry.key.length > 0
        ? authEntry.key
        : undefined;
    if (isKeyMarker(id, entry.apiKey)) {
      row.keyStored = "keychain";
      row.keyTail = keyTail(keys[id]);
    } else if (isPlainApiKey(id, entry.apiKey)) {
      row.keyStored = "plain";
      row.keyTail = keyTail(entry.apiKey);
    } else if (authKey !== undefined) {
      row.keyStored = "plain";
      row.keyTail = keyTail(authKey);
    }
    sources.push(row);
  }

  const providerIds = new Set(Object.keys(models.providers ?? {}));
  for (const [id, entry] of Object.entries(auth)) {
    if (providerIds.has(id)) continue;
    if (entry.type !== "api_key" || typeof entry.key !== "string" || entry.key.length === 0) continue;
    const kind: SourceKind = id === "deepseek" ? "deepseek" : "openai";
    sources.push({
      id,
      name: meta[id]?.name ?? defaultName(id),
      kind,
      baseUrl: presetBaseUrl(kind),
      keyStored: "plain",
      keyTail: keyTail(entry.key),
      test: "untested",
      models: [],
    });
  }

  const plainIds = new Set(findPlainKeys(home).map((item) => item.id));
  return {
    available,
    sources,
    tavilyTail: keyTail(keys.tavily),
    plainCount: plainIds.size,
  };
}
