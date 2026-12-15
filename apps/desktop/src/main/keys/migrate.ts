import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readKeys, writeKeys, type KeyCipher } from "./key-store.js";
import {
  keyMarker,
  readModelsJson,
  writeModelsJson,
  type ModelsJson,
  type ProviderEntry,
} from "./models-file.js";

export const AUTH_FILE = "auth.json";

export interface PlainKey {
  id: string;
  where: "models" | "auth";
}

export interface AuthEntry {
  type?: unknown;
  key?: unknown;
  [key: string]: unknown;
}

export type AuthData = Record<string, AuthEntry>;

export function readAuthFile(home: string): AuthData {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(home, AUTH_FILE), "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const data: AuthData = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        data[id] = value as AuthEntry;
      }
    }
    return data;
  } catch {
    return {};
  }
}

export function isPlainApiKey(id: string, apiKey: string | undefined): boolean {
  if (typeof apiKey !== "string" || apiKey.length === 0) return false;
  if (apiKey === keyMarker(id)) return false;
  return !apiKey.startsWith("$") && !apiKey.startsWith("!");
}

function isAuthPlainKey(entry: AuthEntry | undefined): entry is AuthEntry & { key: string } {
  return (
    !!entry &&
    entry.type === "api_key" &&
    typeof entry.key === "string" &&
    entry.key.length > 0
  );
}

export function findPlainKeys(home: string): PlainKey[] {
  const found: PlainKey[] = [];
  const models = readModelsJson(home);
  const providers = models.providers ?? {};
  for (const [id, entry] of Object.entries(providers)) {
    if (isPlainApiKey(id, entry?.apiKey)) found.push({ id, where: "models" });
  }
  const auth = readAuthFile(home);
  for (const [id, entry] of Object.entries(auth)) {
    if (isAuthPlainKey(entry)) found.push({ id, where: "auth" });
  }
  return found;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function backupStamp(date: Date): string {
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${day}-${time}`;
}

export function migratePlainKeys(
  home: string,
  cipher: KeyCipher,
  now: Date = new Date(),
): { moved: string[] } {
  if (!cipher.available()) throw new Error("这台电脑的钥匙串不能用，密钥没有保存");
  const plain = findPlainKeys(home);
  if (plain.length === 0) return { moved: [] };

  const keys = readKeys(home, cipher);
  const models = readModelsJson(home);
  const providers: Record<string, ProviderEntry> = { ...(models.providers ?? {}) };
  const auth = readAuthFile(home);
  const moved: string[] = [];
  const fromModels = new Set<string>();

  for (const item of plain) {
    if (item.where !== "models") continue;
    const entry = providers[item.id];
    const apiKey = entry?.apiKey;
    if (typeof apiKey !== "string" || !isPlainApiKey(item.id, apiKey)) continue;
    keys[item.id] = apiKey;
    providers[item.id] = { ...entry, apiKey: keyMarker(item.id) };
    fromModels.add(item.id);
    if (!moved.includes(item.id)) moved.push(item.id);
  }

  let authChanged = false;
  for (const item of plain) {
    if (item.where !== "auth") continue;
    const entry = auth[item.id];
    if (!isAuthPlainKey(entry)) continue;
    delete auth[item.id];
    authChanged = true;
    if (!fromModels.has(item.id)) {
      keys[item.id] = entry.key;
      providers[item.id] = { ...(providers[item.id] ?? {}), apiKey: keyMarker(item.id) };
    }
    if (!moved.includes(item.id)) moved.push(item.id);
  }

  writeKeys(home, cipher, keys);
  writeModelsJson(home, { ...models, providers } as ModelsJson);
  if (authChanged) {
    const target = join(home, AUTH_FILE);
    mkdirSync(home, { recursive: true, mode: 0o700 });
    if (existsSync(target)) {
      copyFileSync(target, join(home, `${AUTH_FILE}.bak-keys-${backupStamp(now)}`));
    }
    const temp = `${target}.${process.pid}.tmp`;
    writeFileSync(temp, `${JSON.stringify(auth, null, 2)}\n`, { mode: 0o600 });
    renameSync(temp, target);
  }
  return { moved };
}
