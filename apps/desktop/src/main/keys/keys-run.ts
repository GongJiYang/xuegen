import type { DataResponse } from "../../shared/data-protocol.js";
import {
  DEFAULT_SOURCE_NAMES,
  type KeysRequest,
  type ProbeResult,
  type SourceMeta,
} from "../../shared/model-sources.js";
import { keyEnv, readKeys, writeKeys, type KeyCipher } from "./key-store.js";
import {
  inferKind,
  readModelsJson,
  removeProvider,
  slugId,
  upsertProvider,
  writeModelsJson,
  type ModelsJson,
} from "./models-file.js";
import { isPlainApiKey, migratePlainKeys, readAuthFile } from "./migrate.js";
import { buildOverview } from "./overview.js";
import { probeSource, type FetchLike } from "./probe.js";
import { readSourcesMeta, recordTest, writeSourcesMeta } from "./sources-meta.js";
import { setTavilyHeader } from "./mcp-file.js";

export interface KeysDeps {
  cipher: KeyCipher;
  fetch: FetchLike;
  notify(env: Record<string, string>): void;
  now?: () => Date;
}

let host: KeysDeps | null = null;

export function setKeysHost(deps: KeysDeps): void {
  host = deps;
}

export async function keysRunHosted(home: string, request: KeysRequest): Promise<DataResponse> {
  if (host === null) return { ok: false, code: "unknown", error: "设置还没准备好，请稍后再试" };
  return keysRun(home, request, host);
}

function fail(error: string): DataResponse {
  return { ok: false, code: "unknown", error };
}

function failOf(error: unknown): DataResponse {
  return fail(error instanceof Error ? error.message : String(error));
}

function findStoredKey(
  home: string,
  id: string,
  keys: Record<string, string>,
  models: ModelsJson,
): string | undefined {
  if (keys[id]) return keys[id];
  const modelsKey = models.providers?.[id]?.apiKey;
  if (typeof modelsKey === "string" && isPlainApiKey(id, modelsKey)) return modelsKey;
  const authEntry = readAuthFile(home)[id];
  if (
    authEntry &&
    authEntry.type === "api_key" &&
    typeof authEntry.key === "string" &&
    authEntry.key.length > 0
  ) {
    return authEntry.key;
  }
  return undefined;
}

async function testSource(
  home: string,
  request: Extract<KeysRequest, { kind: "keys.test" }>,
  deps: KeysDeps,
  clock: () => Date,
): Promise<DataResponse> {
  const keys = readKeys(home, deps.cipher);
  const models = readModelsJson(home);
  let apiKey = request.source.apiKey;
  if (apiKey === undefined && request.id !== undefined) {
    apiKey = findStoredKey(home, request.id, keys, models);
  }
  if (!apiKey) return fail("还没有填密钥");
  const result: ProbeResult = await probeSource(
    { kind: request.source.kind, baseUrl: request.source.baseUrl, apiKey },
    deps.fetch,
  );
  if (request.id !== undefined) {
    const id = request.id;
    const meta = readSourcesMeta(home);
    if (!meta[id]) {
      const inModels = Object.prototype.hasOwnProperty.call(models.providers ?? {}, id);
      const inAuth = Object.prototype.hasOwnProperty.call(readAuthFile(home), id);
      if (inModels || inAuth) {
        meta[id] = {
          name: DEFAULT_SOURCE_NAMES[id] ?? id,
          kind: inferKind(models.providers?.[id] ?? {}, id),
          test: "untested",
        };
      }
    }
    if (meta[id]) writeSourcesMeta(home, recordTest(meta, id, result, clock()));
  }
  return { ok: true, data: result };
}

function saveSource(
  home: string,
  request: Extract<KeysRequest, { kind: "keys.save" }>,
  deps: KeysDeps,
  clock: () => Date,
): DataResponse {
  if (!deps.cipher.available()) return fail("这台电脑的钥匙串不能用，密钥没有保存");
  const models = readModelsJson(home);
  const auth = readAuthFile(home);
  const id =
    request.draft.id ??
    slugId(request.draft.name, [...Object.keys(models.providers ?? {}), ...Object.keys(auth)]);
  const keys = readKeys(home, deps.cipher);
  const apiKey =
    request.draft.apiKey !== undefined
      ? request.draft.apiKey
      : findStoredKey(home, id, keys, models);
  if (!apiKey) return fail("还没有填密钥");
  keys[id] = apiKey;
  writeKeys(home, deps.cipher, keys);
  writeModelsJson(home, upsertProvider(models, id, request.draft));
  const meta = readSourcesMeta(home);
  const previous = meta[id];
  const next: SourceMeta = {
    name: request.draft.name,
    kind: request.draft.kind,
    test: request.test?.state ?? previous?.test ?? "untested",
  };
  if (request.test !== undefined) {
    next.testedAt = clock().toISOString();
    if (request.test.ms !== undefined) next.ms = request.test.ms;
  } else {
    if (previous?.testedAt !== undefined) next.testedAt = previous.testedAt;
    if (previous?.ms !== undefined) next.ms = previous.ms;
  }
  meta[id] = next;
  writeSourcesMeta(home, meta);
  deps.notify(keyEnv(readKeys(home, deps.cipher)));
  return { ok: true, data: buildOverview(home, deps.cipher) };
}

function removeSource(
  home: string,
  request: Extract<KeysRequest, { kind: "keys.remove" }>,
  deps: KeysDeps,
): DataResponse {
  const models = readModelsJson(home);
  if (!Object.prototype.hasOwnProperty.call(models.providers ?? {}, request.id)) {
    return fail("找不到这个来源");
  }
  writeModelsJson(home, removeProvider(models, request.id));
  const keys = readKeys(home, deps.cipher);
  delete keys[request.id];
  if (deps.cipher.available()) writeKeys(home, deps.cipher, keys);
  const meta = readSourcesMeta(home);
  if (Object.prototype.hasOwnProperty.call(meta, request.id)) {
    delete meta[request.id];
    writeSourcesMeta(home, meta);
  }
  deps.notify(keyEnv(readKeys(home, deps.cipher)));
  return { ok: true, data: buildOverview(home, deps.cipher) };
}

function migrateKeys(home: string, deps: KeysDeps, clock: () => Date): DataResponse {
  try {
    const { moved } = migratePlainKeys(home, deps.cipher, clock());
    if (moved.length > 0) deps.notify(keyEnv(readKeys(home, deps.cipher)));
    return { ok: true, data: { moved, overview: buildOverview(home, deps.cipher) } };
  } catch (error) {
    return failOf(error);
  }
}

function setTavily(
  home: string,
  request: Extract<KeysRequest, { kind: "keys.tavily" }>,
  deps: KeysDeps,
  clock: () => Date,
): DataResponse {
  const now = clock();
  if (request.apiKey !== null) {
    if (!deps.cipher.available()) return fail("这台电脑的钥匙串不能用，密钥没有保存");
    const keys = readKeys(home, deps.cipher);
    keys.tavily = request.apiKey;
    writeKeys(home, deps.cipher, keys);
    try {
      setTavilyHeader(home, true, now);
    } catch (error) {
      deps.notify(keyEnv(readKeys(home, deps.cipher)));
      return failOf(error);
    }
    deps.notify(keyEnv(readKeys(home, deps.cipher)));
    return { ok: true, data: buildOverview(home, deps.cipher) };
  }
  const keys = readKeys(home, deps.cipher);
  delete keys.tavily;
  if (deps.cipher.available()) writeKeys(home, deps.cipher, keys);
  try {
    setTavilyHeader(home, false, now);
  } catch (error) {
    deps.notify(keyEnv(readKeys(home, deps.cipher)));
    return failOf(error);
  }
  deps.notify(keyEnv(readKeys(home, deps.cipher)));
  return { ok: true, data: buildOverview(home, deps.cipher) };
}

function setExa(
  home: string,
  request: Extract<KeysRequest, { kind: "keys.exa" }>,
  deps: KeysDeps,
): DataResponse {
  if (request.apiKey !== null) {
    if (!deps.cipher.available()) return fail("这台电脑的钥匙串不能用，密钥没有保存");
    const keys = readKeys(home, deps.cipher);
    keys.exa = request.apiKey;
    writeKeys(home, deps.cipher, keys);
    deps.notify(keyEnv(readKeys(home, deps.cipher)));
    return { ok: true, data: buildOverview(home, deps.cipher) };
  }
  const keys = readKeys(home, deps.cipher);
  delete keys.exa;
  if (deps.cipher.available()) writeKeys(home, deps.cipher, keys);
  deps.notify(keyEnv(readKeys(home, deps.cipher)));
  return { ok: true, data: buildOverview(home, deps.cipher) };
}

export async function keysRun(
  home: string,
  request: KeysRequest,
  deps: KeysDeps,
): Promise<DataResponse> {
  const clock = deps.now ?? (() => new Date());
  switch (request.kind) {
    case "keys.overview":
      return { ok: true, data: buildOverview(home, deps.cipher) };
    case "keys.test":
      return testSource(home, request, deps, clock);
    case "keys.save":
      return saveSource(home, request, deps, clock);
    case "keys.remove":
      return removeSource(home, request, deps);
    case "keys.migrate":
      return migrateKeys(home, deps, clock);
    case "keys.tavily":
      return setTavily(home, request, deps, clock);
    case "keys.exa":
      return setExa(home, request, deps);
  }
}
