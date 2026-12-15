// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KeyCipher } from "./key-store.js";
import { KEYS_FILE, readKeys, writeKeys } from "./key-store.js";
import { MODELS_FILE, keyMarker, readModelsJson } from "./models-file.js";
import { AUTH_FILE, findPlainKeys, migratePlainKeys } from "./migrate.js";

const homes: string[] = [];

function tempHome(): string {
  const home = mkdtempSync(join(tmpdir(), "xuegen-keys-"));
  homes.push(home);
  return home;
}

const xorCipher: KeyCipher = {
  available: () => true,
  encrypt: (plain) => Buffer.from([...Buffer.from(plain)].map((byte) => byte ^ 0x5a)),
  decrypt: (data) => Buffer.from([...data].map((byte) => byte ^ 0x5a)).toString("utf8"),
};

const unavailableCipher: KeyCipher = {
  available: () => false,
  encrypt: () => {
    throw new Error("unavailable");
  },
  decrypt: () => {
    throw new Error("unavailable");
  },
};

function readJson(home: string, name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(home, name), "utf8")) as Record<string, unknown>;
}

function allFiles(home: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(home, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...allFiles(home, rel));
    else out.push(rel);
  }
  return out;
}

const FIXED_NOW = new Date(2026, 11, 10, 9, 8, 7);

afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

describe("migrate", () => {
  it("findPlainKeys 只列 models 明文（跳过 $ 和 !）与 auth 的 api_key，且先 models 后 auth", () => {
    const home = tempHome();
    writeFileSync(
      join(home, MODELS_FILE),
      JSON.stringify({
        providers: {
          a: { apiKey: "sk-a" },
          b: { apiKey: "$ENV_B" },
          c: { apiKey: "!pass show c" },
          d: { apiKey: keyMarker("d") },
        },
      }),
    );
    writeFileSync(
      join(home, AUTH_FILE),
      JSON.stringify({
        deepseek: { type: "api_key", key: "sk-ds" },
        gh: { type: "oauth", access: "x" },
      }),
    );
    expect(findPlainKeys(home)).toEqual([
      { id: "a", where: "models" },
      { id: "deepseek", where: "auth" },
    ]);
  });

  it("搬完明文密钥：钥匙串保存、models 换占位、auth 删项并备份，磁盘上无明文", () => {
    const home = tempHome();
    writeKeys(home, xorCipher, { x: "sk-x" });
    writeFileSync(
      join(home, MODELS_FILE),
      JSON.stringify(
        {
          providers: {
            a: { apiKey: "sk-a", baseUrl: "https://a.test" },
            b: { apiKey: "$ENV_B" },
            c: { apiKey: "!pass show c" },
            d: { apiKey: keyMarker("d") },
          },
        },
        null,
        2,
      ),
    );
    const originalAuth = `${JSON.stringify(
      {
        deepseek: { type: "api_key", key: "sk-ds" },
        gh: { type: "oauth", access: "keep-me" },
      },
      null,
      2,
    )}\n`;
    writeFileSync(join(home, AUTH_FILE), originalAuth);

    const result = migratePlainKeys(home, xorCipher, FIXED_NOW);
    expect(result).toEqual({ moved: ["a", "deepseek"] });
    expect(readKeys(home, xorCipher)).toEqual({ x: "sk-x", a: "sk-a", deepseek: "sk-ds" });

    const models = readModelsJson(home);
    expect(models.providers?.a?.apiKey).toBe(keyMarker("a"));
    expect(models.providers?.a?.baseUrl).toBe("https://a.test");
    expect(models.providers?.b?.apiKey).toBe("$ENV_B");
    expect(models.providers?.c?.apiKey).toBe("!pass show c");
    expect(models.providers?.d?.apiKey).toBe(keyMarker("d"));
    expect(models.providers?.deepseek).toEqual({ apiKey: keyMarker("deepseek") });

    expect(readJson(home, AUTH_FILE)).toEqual({ gh: { type: "oauth", access: "keep-me" } });
    const backups = readdirSync(home).filter((name) => name.startsWith("auth.json.bak-keys-"));
    expect(backups).toEqual(["auth.json.bak-keys-20261210-090807"]);
    expect(readFileSync(join(home, backups[0] ?? ""), "utf8")).toBe(originalAuth);

    for (const rel of allFiles(home)) {
      if (rel.includes(".bak-keys-")) continue;
      const content = readFileSync(join(home, rel)).toString("utf8");
      expect(content).not.toContain("sk-a");
      expect(content).not.toContain("sk-ds");
    }
  });

  it("同一个 id 两处都是明文时以 models 为准，auth 里的删除", () => {
    const home = tempHome();
    writeFileSync(
      join(home, MODELS_FILE),
      JSON.stringify({ providers: { x: { apiKey: "sk-m" } } }),
    );
    writeFileSync(
      join(home, AUTH_FILE),
      JSON.stringify({ x: { type: "api_key", key: "sk-auth" }, y: { type: "oauth" } }),
    );
    expect(migratePlainKeys(home, xorCipher, FIXED_NOW)).toEqual({ moved: ["x"] });
    expect(readKeys(home, xorCipher)).toEqual({ x: "sk-m" });
    expect(readJson(home, AUTH_FILE)).toEqual({ y: { type: "oauth" } });
  });

  it("没有明文时不改任何文件、不新建文件", () => {
    const home = tempHome();
    writeKeys(home, xorCipher, { a: "sk-a" });
    writeFileSync(
      join(home, MODELS_FILE),
      JSON.stringify({ providers: { a: { apiKey: keyMarker("a") } } }),
    );
    writeFileSync(join(home, AUTH_FILE), JSON.stringify({ gh: { type: "oauth" } }));
    const names = readdirSync(home).sort();
    const mtimes = names.map((name) => statSync(join(home, name)).mtimeMs);
    expect(migratePlainKeys(home, xorCipher, FIXED_NOW)).toEqual({ moved: [] });
    expect(readdirSync(home).sort()).toEqual(names);
    expect(names.map((name) => statSync(join(home, name)).mtimeMs)).toEqual(mtimes);
  });

  it("钥匙串不可用时抛中文错误，models.json 和 auth.json 都不变", () => {
    const home = tempHome();
    const models = JSON.stringify({ providers: { a: { apiKey: "sk-a" } } });
    const auth = JSON.stringify({ deepseek: { type: "api_key", key: "sk-ds" } });
    writeFileSync(join(home, MODELS_FILE), models);
    writeFileSync(join(home, AUTH_FILE), auth);
    expect(() => migratePlainKeys(home, unavailableCipher, FIXED_NOW)).toThrow(
      "这台电脑的钥匙串不能用，密钥没有保存",
    );
    expect(readFileSync(join(home, MODELS_FILE), "utf8")).toBe(models);
    expect(readFileSync(join(home, AUTH_FILE), "utf8")).toBe(auth);
    expect(readdirSync(home).sort()).toEqual([AUTH_FILE, MODELS_FILE].sort());
    expect(readdirSync(home)).not.toContain(KEYS_FILE);
  });
});
