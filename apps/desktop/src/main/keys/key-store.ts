import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface KeyCipher {
  available(): boolean;
  encrypt(plain: string): Buffer;
  decrypt(data: Buffer): string;
}

export const KEYS_FILE = "keys.enc";

export function keyEnvName(id: string): string {
  const normalized = id.toUpperCase().replace(/[^A-Z0-9]/g, "_");
  return `XUEGEN_KEY_${normalized}_API_KEY`;
}

export function readKeys(home: string, cipher: KeyCipher): Record<string, string> {
  if (!cipher.available()) return {};
  try {
    const data = readFileSync(join(home, KEYS_FILE));
    const parsed: unknown = JSON.parse(cipher.decrypt(data));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const keys: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string" && value.length > 0) keys[key] = value;
    }
    return keys;
  } catch {
    return {};
  }
}

export function writeKeys(home: string, cipher: KeyCipher, keys: Record<string, string>): void {
  if (!cipher.available()) throw new Error("这台电脑的钥匙串不能用，密钥没有保存");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const target = join(home, KEYS_FILE);
  const temp = `${target}.${process.pid}.tmp`;
  writeFileSync(temp, cipher.encrypt(JSON.stringify(keys)), { mode: 0o600 });
  renameSync(temp, target);
}

export function keyEnv(keys: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [id, value] of Object.entries(keys)) env[keyEnvName(id)] = value;
  return env;
}

export function keyTail(key: string | undefined): string {
  if (!key || key.length <= 4) return "";
  return key.slice(-4);
}
