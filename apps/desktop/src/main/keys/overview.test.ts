// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KeyCipher } from "./key-store.js";
import { writeKeys } from "./key-store.js";
import { MODELS_FILE, keyMarker } from "./models-file.js";
import { AUTH_FILE } from "./migrate.js";
import { buildOverview } from "./overview.js";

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

function seedHome(): string {
  const home = tempHome();
  writeKeys(home, xorCipher, { kb: "sk-kb-secret-8888", tavily: "tv-secret-4321", exa: "exa-secret-8765" });
  writeFileSync(
    join(home, MODELS_FILE),
    JSON.stringify({
      providers: {
        kb: {
          api: "anthropic-messages",
          apiKey: keyMarker("kb"),
          models: [{ id: "claude-x", name: "Claude X" }, { id: "claude-y" }],
        },
        gw: { apiKey: "sk-gw-plain-1111" },
        none: { baseUrl: "https://api.deepseek.com/v1", models: [{ id: "deepseek-chat" }] },
        authkeyed: { baseUrl: "https://a.example/v1" },
      },
    }),
  );
  writeFileSync(
    join(home, "sources.json"),
    JSON.stringify({
      gw: {
        name: "本机网关",
        kind: "gateway",
        test: "ok",
        testedAt: "2026-12-01T00:00:00.000Z",
        ms: 42,
      },
    }),
  );
  writeFileSync(
    join(home, AUTH_FILE),
    JSON.stringify({
      authkeyed: { type: "api_key", key: "sk-auth-row-3333" },
      deepseek: { type: "api_key", key: "sk-auth-ds-2222" },
      gh: { type: "oauth", access: "token" },
    }),
  );
  return home;
}

afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

describe("overview", () => {
  it("Exa 密钥只给尾号，不出现在来源列表也不计入明文搬迁", () => {
    const home = tempHome();
    writeKeys(home, xorCipher, { exa: "exa-only-2468" });
    const overview = buildOverview(home, xorCipher);
    expect(overview.exaTail).toBe("2468");
    expect(overview.sources).toEqual([]);
    expect(overview.plainCount).toBe(0);
  });

  it("没有 Exa 密钥时尾号为空", () => {
    const home = tempHome();
    expect(buildOverview(home, xorCipher).exaTail).toBe("");
  });

  it("按 models 键顺序出各来源行，再补 auth 独有的项，逐字段正确", () => {
    const home = seedHome();
    const overview = buildOverview(home, xorCipher);
    expect(overview.available).toBe(true);
    expect(overview.tavilyTail).toBe("4321");
    expect(overview.exaTail).toBe("8765");
    expect(overview.plainCount).toBe(3);
    expect(overview.sources).toEqual([
      {
        id: "kb",
        name: "kb",
        kind: "anthropic",
        baseUrl: "",
        keyStored: "keychain",
        keyTail: "8888",
        test: "untested",
        models: [{ id: "claude-x", name: "Claude X" }, { id: "claude-y" }],
      },
      {
        id: "gw",
        name: "本机网关",
        kind: "gateway",
        baseUrl: "http://127.0.0.1:7864/v1",
        keyStored: "plain",
        keyTail: "1111",
        test: "ok",
        testedAt: "2026-12-01T00:00:00.000Z",
        ms: 42,
        models: [],
      },
      {
        id: "none",
        name: "none",
        kind: "deepseek",
        baseUrl: "https://api.deepseek.com/v1",
        keyStored: "none",
        keyTail: "",
        test: "untested",
        models: [{ id: "deepseek-chat" }],
      },
      {
        id: "authkeyed",
        name: "authkeyed",
        kind: "openai",
        baseUrl: "https://a.example/v1",
        keyStored: "plain",
        keyTail: "3333",
        test: "untested",
        models: [],
      },
      {
        id: "deepseek",
        name: "DeepSeek 官方",
        kind: "deepseek",
        baseUrl: "https://api.deepseek.com/v1",
        keyStored: "plain",
        keyTail: "2222",
        test: "untested",
        models: [],
      },
    ]);
    const noneRow = overview.sources[2];
    expect(noneRow).toBeDefined();
    expect(noneRow && "testedAt" in noneRow).toBe(false);
    expect(noneRow && "ms" in noneRow).toBe(false);
  });

  it("只有占位密钥的 deepseek 仍推断为 DeepSeek 并回落到预设地址", () => {
    const home = tempHome();
    writeFileSync(
      join(home, MODELS_FILE),
      JSON.stringify({ providers: { deepseek: { apiKey: keyMarker("deepseek") } } }),
    );
    const overview = buildOverview(home, xorCipher);
    expect(overview.sources).toEqual([
      {
        id: "deepseek",
        name: "DeepSeek 官方",
        kind: "deepseek",
        baseUrl: "https://api.deepseek.com/v1",
        keyStored: "keychain",
        keyTail: "",
        test: "untested",
        models: [],
      },
    ]);
  });

  it("没有起名的老来源用默认名", () => {
    const home = tempHome();
    writeFileSync(
      join(home, MODELS_FILE),
      JSON.stringify({
        providers: {
          opendesign: { baseUrl: "https://amr-link.open-design.ai/v1" },
          minimax: { baseUrl: "https://api.minimax.chat/v1" },
          workbuddy: { baseUrl: "http://127.0.0.1:7864/v1" },
        },
      }),
    );
    const names = Object.fromEntries(buildOverview(home, xorCipher).sources.map((row) => [row.id, row.name]));
    expect(names).toEqual({
      opendesign: "OpenDesign",
      minimax: "MiniMax",
      workbuddy: "WorkBuddy 网关",
    });
  });

  it("plainCount 对同一个 id 只算一次", () => {
    const home = tempHome();
    writeFileSync(
      join(home, MODELS_FILE),
      JSON.stringify({ providers: { x: { apiKey: "sk-x-1111" } } }),
    );
    writeFileSync(
      join(home, AUTH_FILE),
      JSON.stringify({ x: { type: "api_key", key: "sk-x-2222" } }),
    );
    const overview = buildOverview(home, xorCipher);
    expect(overview.plainCount).toBe(1);
    expect(overview.sources).toHaveLength(1);
    expect(overview.sources[0]?.keyStored).toBe("plain");
    expect(overview.sources[0]?.keyTail).toBe("1111");
  });

  it("返回值里不出现任何完整密钥", () => {
    const home = seedHome();
    const raw = JSON.stringify(buildOverview(home, xorCipher));
    for (const secret of [
      "sk-kb-secret-8888",
      "sk-gw-plain-1111",
      "sk-auth-row-3333",
      "sk-auth-ds-2222",
      "tv-secret-4321",
    ]) {
      expect(raw).not.toContain(secret);
    }
  });

  it("钥匙串不可用时 available 为 false，keychain 行的 keyTail 为空，其余照常", () => {
    const home = seedHome();
    const overview = buildOverview(home, unavailableCipher);
    expect(overview.available).toBe(false);
    expect(overview.tavilyTail).toBe("");
    expect(overview.sources[0]).toEqual({
      id: "kb",
      name: "kb",
      kind: "anthropic",
      baseUrl: "",
      keyStored: "keychain",
      keyTail: "",
      test: "untested",
      models: [{ id: "claude-x", name: "Claude X" }, { id: "claude-y" }],
    });
    expect(overview.sources[1]?.keyStored).toBe("plain");
    expect(overview.sources[1]?.keyTail).toBe("1111");
    expect(overview.sources[3]?.keyTail).toBe("3333");
    expect(overview.sources[4]?.keyTail).toBe("2222");
    expect(overview.plainCount).toBe(3);
  });
});
