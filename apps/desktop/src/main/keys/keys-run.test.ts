// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KeysOverview, ProbeResult, SourceMeta } from "../../shared/model-sources.js";
import type { DataResponse } from "../../shared/data-protocol.js";
import type { KeyCipher } from "./key-store.js";
import { readKeys, writeKeys } from "./key-store.js";
import { keyMarker, readModelsJson, writeModelsJson } from "./models-file.js";
import { AUTH_FILE, readAuthFile } from "./migrate.js";
import { MCP_FILE } from "./mcp-file.js";
import { readSourcesMeta, writeSourcesMeta } from "./sources-meta.js";
import { keysRun, keysRunHosted, type KeysDeps } from "./keys-run.js";

const homes: string[] = [];

function tempHome(): string {
  const home = mkdtempSync(join(tmpdir(), "xuegen-keys-run-"));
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

const FIXED_NOW = new Date(2026, 11, 10, 9, 8, 7);

function makeFetch(models: string[] = ["m1"]) {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const fetchImpl = async (
    url: string,
    init: { headers: Record<string, string>; signal: AbortSignal },
  ): Promise<{ status: number; json(): Promise<unknown> }> => {
    calls.push({ url, headers: init.headers });
    return { status: 200, json: async () => ({ data: models.map((id) => ({ id })) }) };
  };
  return { calls, fetchImpl };
}

function deps(overrides: Partial<KeysDeps> = {}) {
  const notify = vi.fn<(env: Record<string, string>) => void>();
  const fake = makeFetch();
  const value: KeysDeps = {
    cipher: xorCipher,
    fetch: fake.fetchImpl,
    notify,
    now: () => FIXED_NOW,
    ...overrides,
  };
  return { deps: value, notify, calls: fake.calls };
}

function readJson(home: string, name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(home, name), "utf8")) as Record<string, unknown>;
}

function overviewOf(result: DataResponse): KeysOverview {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.data as KeysOverview;
}

function probeOf(result: DataResponse): ProbeResult {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.data as ProbeResult;
}

afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

describe("keysRunHosted", () => {
  it("没有设置时返回固定失败", async () => {
    expect(await keysRunHosted(tempHome(), { kind: "keys.overview" })).toEqual({
      ok: false,
      code: "unknown",
      error: "设置还没准备好，请稍后再试",
    });
  });
});

describe("keysRun", () => {
  it("save 新来源：按 auth 里已占用的 id 顺延，写三处并通知环境变量", async () => {
    const home = tempHome();
    writeFileSync(join(home, AUTH_FILE), JSON.stringify({ deepseek: { type: "api_key", key: "sk-auth-0001" } }));
    const { deps: d, notify } = deps();
    const result = await keysRun(
      home,
      {
        kind: "keys.save",
        draft: {
          name: "DeepSeek 官方",
          kind: "deepseek",
          baseUrl: "https://api.deepseek.com/v1",
          apiKey: "sk-new-secret-1234",
          models: [{ id: "deepseek-chat" }],
        },
      },
      d,
    );
    const overview = overviewOf(result);
    const models = readModelsJson(home);
    expect(models.providers?.["deepseek-2"]?.apiKey).toBe(keyMarker("deepseek-2"));
    expect(readKeys(home, xorCipher)).toEqual({ "deepseek-2": "sk-new-secret-1234" });
    const meta = readSourcesMeta(home);
    expect(meta["deepseek-2"]).toEqual({ name: "DeepSeek 官方", kind: "deepseek", test: "untested" });
    expect(notify).toHaveBeenCalledWith({ XUEGEN_KEY_DEEPSEEK_2_API_KEY: "sk-new-secret-1234" });
    const row = overview.sources.find((item) => item.id === "deepseek-2");
    expect(row?.keyStored).toBe("keychain");
    expect(row?.keyTail).toBe("1234");
  });

  it("save 新建叫 exa 或 tavily 的来源不会覆盖同名的搜索密钥", async () => {
    const home = tempHome();
    writeKeys(home, xorCipher, { exa: "exa-secret-1111", tavily: "tv-secret-2222" });
    const { deps: d } = deps();
    const exaResult = await keysRun(
      home,
      {
        kind: "keys.save",
        draft: {
          name: "Exa",
          kind: "openai",
          baseUrl: "https://example.com/v1",
          apiKey: "sk-source-exa-3333",
          models: [{ id: "m1" }],
        },
      },
      d,
    );
    overviewOf(exaResult);
    const tavilyResult = await keysRun(
      home,
      {
        kind: "keys.save",
        draft: {
          name: "Tavily",
          kind: "openai",
          baseUrl: "https://example.com/v1",
          apiKey: "sk-source-tavily-4444",
          models: [{ id: "m1" }],
        },
      },
      d,
    );
    overviewOf(tavilyResult);
    const keys = readKeys(home, xorCipher);
    expect(keys.exa).toBe("exa-secret-1111");
    expect(keys.tavily).toBe("tv-secret-2222");
    expect(keys["exa-2"]).toBe("sk-source-exa-3333");
    expect(keys["tavily-2"]).toBe("sk-source-tavily-4444");
    expect(readModelsJson(home).providers?.["exa-2"]?.apiKey).toBe(keyMarker("exa-2"));
    expect(readModelsJson(home).providers?.["tavily-2"]?.apiKey).toBe(keyMarker("tavily-2"));
  });

  it("save 改已有来源：把 models 里的明文搬进钥匙串，并记录测试结果", async () => {
    const home = tempHome();
    writeModelsJson(home, {
      providers: {
        relay: {
          baseUrl: "https://relay.example/v1",
          api: "openai-completions",
          apiKey: "sk-plain-relay-5678",
          models: [{ id: "old" }],
        },
      },
    });
    const { deps: d } = deps();
    const result = await keysRun(
      home,
      {
        kind: "keys.save",
        draft: {
          id: "relay",
          name: "Relay",
          kind: "gateway",
          baseUrl: "https://relay.example/v1",
          models: [{ id: "new-model" }],
        },
        test: { state: "ok", ms: 800, models: [] },
      },
      d,
    );
    overviewOf(result);
    expect(readKeys(home, xorCipher).relay).toBe("sk-plain-relay-5678");
    expect(readModelsJson(home).providers?.relay?.apiKey).toBe(keyMarker("relay"));
    const meta = readSourcesMeta(home);
    expect(meta.relay).toEqual({
      name: "Relay",
      kind: "gateway",
      test: "ok",
      testedAt: FIXED_NOW.toISOString(),
      ms: 800,
    });
  });

  it("save 没有密钥时失败且不创建任何文件", async () => {
    const home = tempHome();
    const { deps: d, notify } = deps();
    const result = await keysRun(
      home,
      {
        kind: "keys.save",
        draft: { name: "空", kind: "openai", baseUrl: "", models: [] },
      },
      d,
    );
    expect(result).toEqual({ ok: false, code: "unknown", error: "还没有填密钥" });
    expect(readdirSync(home)).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });

  it("test 用钥匙串里的密钥并记录 meta，没有 id 不写 meta", async () => {
    const home = tempHome();
    writeModelsJson(home, {
      providers: { deepseek: { baseUrl: "https://api.deepseek.com/v1", apiKey: keyMarker("deepseek") } },
    });
    writeKeys(home, xorCipher, { deepseek: "sk-keychain-4321" });
    const meta: Record<string, SourceMeta> = {
      deepseek: { name: "DeepSeek 官方", kind: "deepseek", test: "untested" },
    };
    writeSourcesMeta(home, meta);
    const fake = makeFetch(["ds-chat", "ds-reasoner"]);
    const { deps: d, notify } = deps({ fetch: fake.fetchImpl });
    const result = await keysRun(
      home,
      {
        kind: "keys.test",
        id: "deepseek",
        source: { kind: "deepseek", baseUrl: "https://api.deepseek.com/v1" },
      },
      d,
    );
    const probe = probeOf(result);
    expect(probe.state).toBe("ok");
    expect(probe.models).toEqual(["ds-chat", "ds-reasoner"]);
    expect(fake.calls[0]?.headers.Authorization).toBe("Bearer sk-keychain-4321");
    expect(readSourcesMeta(home).deepseek?.test).toBe("ok");
    expect(readSourcesMeta(home).deepseek?.testedAt).toBe(FIXED_NOW.toISOString());
    expect(notify).not.toHaveBeenCalled();

    const other = tempHome();
    const direct = deps();
    const directResult = await keysRun(
      other,
      {
        kind: "keys.test",
        source: { kind: "anthropic", baseUrl: "https://api.anthropic.com", apiKey: "sk-direct-9999" },
      },
      direct.deps,
    );
    expect(probeOf(directResult).state).toBe("ok");
    expect(readSourcesMeta(other)).toEqual({});
  });

  it("test 老来源没有 meta 时按默认名和推断类型新建并记录结果", async () => {
    const home = tempHome();
    writeModelsJson(home, {
      providers: {
        opendesign: { baseUrl: "https://amr-link.open-design.ai/v1", apiKey: keyMarker("opendesign") },
      },
    });
    writeKeys(home, xorCipher, { opendesign: "sk-old-source-1234" });
    const { deps: d } = deps({ fetch: makeFetch(["m1"]).fetchImpl });
    const tested = await keysRun(
      home,
      {
        kind: "keys.test",
        id: "opendesign",
        source: { kind: "openai", baseUrl: "https://amr-link.open-design.ai/v1" },
      },
      d,
    );
    expect(probeOf(tested).state).toBe("ok");
    expect(readSourcesMeta(home).opendesign).toMatchObject({
      name: "OpenDesign",
      kind: "openai",
      test: "ok",
      testedAt: FIXED_NOW.toISOString(),
    });
    const overview = overviewOf(await keysRun(home, { kind: "keys.overview" }, d));
    const row = overview.sources.find((item) => item.id === "opendesign");
    expect(row?.name).toBe("OpenDesign");
    expect(row?.test).toBe("ok");
  });

  it("test 的 id 不在 models 和 auth 里时不新建 meta", async () => {
    const home = tempHome();
    const { deps: d } = deps({ fetch: makeFetch(["m1"]).fetchImpl });
    const result = await keysRun(
      home,
      {
        kind: "keys.test",
        id: "ghost",
        source: { kind: "openai", baseUrl: "https://example.com/v1", apiKey: "sk-direct-1234" },
      },
      d,
    );
    expect(probeOf(result).state).toBe("ok");
    expect(readSourcesMeta(home)).toEqual({});
  });

  it("test 用钥匙串密钥时请求带正确的 Authorization", async () => {
    const home = tempHome();
    writeKeys(home, xorCipher, { deepseek: "sk-keychain-4321" });
    const fake = makeFetch();
    const notify = vi.fn<(env: Record<string, string>) => void>();
    const result = await keysRun(
      home,
      {
        kind: "keys.test",
        id: "deepseek",
        source: { kind: "deepseek", baseUrl: "https://api.deepseek.com/v1" },
      },
      { cipher: xorCipher, fetch: fake.fetchImpl, notify, now: () => FIXED_NOW },
    );
    probeOf(result);
    expect(fake.calls[0]?.headers.Authorization).toBe("Bearer sk-keychain-4321");
  });

  it("test 能回落到 models 和 auth 里的明文密钥，都没有时失败", async () => {
    const modelsHome = tempHome();
    writeModelsJson(modelsHome, {
      providers: { plain: { baseUrl: "https://example.com/v1", apiKey: "sk-models-plain-1111" } },
    });
    const fromModels = makeFetch();
    const fromModelsResult = await keysRun(
      modelsHome,
      { kind: "keys.test", id: "plain", source: { kind: "openai", baseUrl: "https://example.com/v1" } },
      { cipher: xorCipher, fetch: fromModels.fetchImpl, notify: vi.fn(), now: () => FIXED_NOW },
    );
    probeOf(fromModelsResult);
    expect(fromModels.calls[0]?.headers.Authorization).toBe("Bearer sk-models-plain-1111");

    const authHome = tempHome();
    writeFileSync(
      join(authHome, AUTH_FILE),
      JSON.stringify({ gateway: { type: "api_key", key: "sk-auth-plain-2222" } }),
    );
    const fromAuth = makeFetch();
    const fromAuthResult = await keysRun(
      authHome,
      { kind: "keys.test", id: "gateway", source: { kind: "gateway", baseUrl: "http://127.0.0.1:7864/v1" } },
      { cipher: xorCipher, fetch: fromAuth.fetchImpl, notify: vi.fn(), now: () => FIXED_NOW },
    );
    probeOf(fromAuthResult);
    expect(fromAuth.calls[0]?.headers.Authorization).toBe("Bearer sk-auth-plain-2222");

    const emptyHome = tempHome();
    const missing = await keysRun(
      emptyHome,
      { kind: "keys.test", source: { kind: "openai", baseUrl: "https://example.com/v1" } },
      deps().deps,
    );
    expect(missing).toEqual({ ok: false, code: "unknown", error: "还没有填密钥" });
  });

  it("remove 删掉三处并通知；找不到时失败", async () => {
    const home = tempHome();
    writeModelsJson(home, {
      providers: { "gone-id": { baseUrl: "https://example.com/v1", apiKey: keyMarker("gone-id") } },
    });
    writeKeys(home, xorCipher, {
      "gone-id": "sk-gone-1111",
      keep: "sk-keep-0000",
    });
    writeSourcesMeta(home, {
      "gone-id": { name: "要删", kind: "openai", test: "untested" },
      keep: { name: "保留", kind: "openai", test: "untested" },
    });
    const { deps: d, notify } = deps();
    const result = await keysRun(home, { kind: "keys.remove", id: "gone-id" }, d);
    overviewOf(result);
    expect(readModelsJson(home).providers?.["gone-id"]).toBeUndefined();
    expect(readKeys(home, xorCipher)).toEqual({ keep: "sk-keep-0000" });
    expect(readSourcesMeta(home)["gone-id"]).toBeUndefined();
    expect(readSourcesMeta(home).keep).toBeDefined();
    expect(notify).toHaveBeenCalledWith({ XUEGEN_KEY_KEEP_API_KEY: "sk-keep-0000" });
    expect(JSON.stringify(result)).not.toContain("sk-gone-1111");

    const missing = await keysRun(home, { kind: "keys.remove", id: "nope" }, d);
    expect(missing).toEqual({ ok: false, code: "unknown", error: "找不到这个来源" });
  });

  it("migrate 搬运明文并通知，没有明文时不通知", async () => {
    const home = tempHome();
    writeFileSync(
      join(home, AUTH_FILE),
      JSON.stringify({ deepseek: { type: "api_key", key: "sk-migrate-3333" } }),
    );
    const { deps: d, notify } = deps();
    const result = await keysRun(home, { kind: "keys.migrate" }, d);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { moved: string[]; overview: KeysOverview };
      expect(data.moved).toEqual(["deepseek"]);
      const row = data.overview.sources.find((item) => item.id === "deepseek");
      expect(row?.keyStored).toBe("keychain");
    }
    expect(notify).toHaveBeenCalledWith({ XUEGEN_KEY_DEEPSEEK_API_KEY: "sk-migrate-3333" });
    expect(readKeys(home, xorCipher).deepseek).toBe("sk-migrate-3333");
    expect(readAuthFile(home)).toEqual({});

    const clean = tempHome();
    const second = deps();
    const none = await keysRun(clean, { kind: "keys.migrate" }, second.deps);
    expect(none.ok).toBe(true);
    if (none.ok) expect((none.data as { moved: string[] }).moved).toEqual([]);
    expect(second.notify).not.toHaveBeenCalled();
  });

  it("tavily 设置和清除时钥匙串与 mcp.json 同步变化", async () => {
    const home = tempHome();
    const { deps: d, notify } = deps();
    const setResult = await keysRun(home, { kind: "keys.tavily", apiKey: "tv-secret-7890" }, d);
    const setOverview = overviewOf(setResult);
    expect(readKeys(home, xorCipher).tavily).toBe("tv-secret-7890");
    const mcp = readJson(home, MCP_FILE) as {
      mcpServers: { tavily: { headers?: Record<string, string> } };
    };
    expect(mcp.mcpServers.tavily.headers?.Authorization).toBe("Bearer ${XUEGEN_KEY_TAVILY_API_KEY}");
    expect(notify).toHaveBeenCalledWith({ XUEGEN_KEY_TAVILY_API_KEY: "tv-secret-7890" });
    expect(setOverview.tavilyTail).toBe("7890");

    const clearResult = await keysRun(home, { kind: "keys.tavily", apiKey: null }, d);
    const clearOverview = overviewOf(clearResult);
    expect(readKeys(home, xorCipher).tavily).toBeUndefined();
    const cleared = readJson(home, MCP_FILE) as {
      mcpServers: { tavily: { headers?: Record<string, string> } };
    };
    expect(cleared.mcpServers.tavily.headers?.Authorization).toBeUndefined();
    expect(clearOverview.tavilyTail).toBe("");
  });

  it("exa 存取改走钥匙串、马上通知，不写 mcp.json、不进来源列表和明文计数", async () => {
    const home = tempHome();
    const { deps: d, notify } = deps();
    const setResult = await keysRun(home, { kind: "keys.exa", apiKey: "exa-secret-1234" }, d);
    const setOverview = overviewOf(setResult);
    expect(readKeys(home, xorCipher).exa).toBe("exa-secret-1234");
    expect(setOverview.exaTail).toBe("1234");
    expect(setOverview.sources).toEqual([]);
    expect(setOverview.plainCount).toBe(0);
    expect(readdirSync(home).sort()).toEqual(["keys.enc"]);
    expect(notify).toHaveBeenLastCalledWith({ XUEGEN_KEY_EXA_API_KEY: "exa-secret-1234" });

    const changed = await keysRun(home, { kind: "keys.exa", apiKey: "exa-changed-9876" }, d);
    expect(overviewOf(changed).exaTail).toBe("9876");
    expect(readKeys(home, xorCipher).exa).toBe("exa-changed-9876");
    expect(notify).toHaveBeenLastCalledWith({ XUEGEN_KEY_EXA_API_KEY: "exa-changed-9876" });

    const clearResult = await keysRun(home, { kind: "keys.exa", apiKey: null }, d);
    expect(overviewOf(clearResult).exaTail).toBe("");
    expect(readKeys(home, xorCipher).exa).toBeUndefined();
    expect(notify).toHaveBeenLastCalledWith({});
    expect(readdirSync(home).sort()).toEqual(["keys.enc"]);
  });

  it("返回值里不出现任何完整密钥", async () => {
    const home = tempHome();
    const secret = "sk-very-secret-XYZ9876";
    const tvSecret = "tv-very-secret-ABCD4321";
    const exaSecret = "exa-very-secret-WXYZ1234";
    const { deps: d } = deps();
    const results: DataResponse[] = [];
    results.push(
      await keysRun(
        home,
        {
          kind: "keys.save",
          draft: {
            name: "Secret",
            kind: "openai",
            baseUrl: "https://example.com/v1",
            apiKey: secret,
            models: [],
          },
        },
        d,
      ),
    );
    results.push(await keysRun(home, { kind: "keys.overview" }, d));
    results.push(
      await keysRun(
        home,
        { kind: "keys.test", id: "secret", source: { kind: "openai", baseUrl: "https://example.com/v1" } },
        d,
      ),
    );
    results.push(await keysRun(home, { kind: "keys.tavily", apiKey: tvSecret }, d));
    results.push(await keysRun(home, { kind: "keys.exa", apiKey: exaSecret }, d));
    results.push(await keysRun(home, { kind: "keys.overview" }, d));
    results.push(await keysRun(home, { kind: "keys.migrate" }, d));
    results.push(await keysRun(home, { kind: "keys.remove", id: "secret" }, d));
    for (const result of results) {
      const text = JSON.stringify(result);
      expect(text).not.toContain(secret);
      expect(text).not.toContain(tvSecret);
      expect(text).not.toContain(exaSecret);
    }
  });

  it("钥匙串不可用时 save 和 tavily 失败且不写文件", async () => {
    const home = tempHome();
    const { deps: d, notify } = deps({ cipher: unavailableCipher });
    const save = await keysRun(
      home,
      {
        kind: "keys.save",
        draft: { name: "锁", kind: "openai", baseUrl: "", apiKey: "sk-locked-0000", models: [] },
      },
      d,
    );
    expect(save).toEqual({
      ok: false,
      code: "unknown",
      error: "这台电脑的钥匙串不能用，密钥没有保存",
    });
    const tavily = await keysRun(home, { kind: "keys.tavily", apiKey: "tv-locked-0000" }, d);
    expect(tavily).toEqual({
      ok: false,
      code: "unknown",
      error: "这台电脑的钥匙串不能用，密钥没有保存",
    });
    const exa = await keysRun(home, { kind: "keys.exa", apiKey: "exa-locked-0000" }, d);
    expect(exa).toEqual({
      ok: false,
      code: "unknown",
      error: "这台电脑的钥匙串不能用，密钥没有保存",
    });
    expect(readdirSync(home)).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });

  it("migrate 在钥匙串不可用时失败", async () => {
    const home = tempHome();
    writeFileSync(
      join(home, AUTH_FILE),
      JSON.stringify({ deepseek: { type: "api_key", key: "sk-migrate-3333" } }),
    );
    const result = await keysRun(home, { kind: "keys.migrate" }, deps({ cipher: unavailableCipher }).deps);
    expect(result).toEqual({
      ok: false,
      code: "unknown",
      error: "这台电脑的钥匙串不能用，密钥没有保存",
    });
  });
});
