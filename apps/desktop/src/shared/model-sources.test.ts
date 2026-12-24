// @vitest-environment node
import { describe, expect, it } from "vitest";
import { KEY_ENV_RE, isKeysRequest, isSetKeysMessage } from "./model-sources.js";

describe("isKeysRequest", () => {
  it("接受每种请求的合法形状", () => {
    const valid: Record<string, unknown>[] = [
      { kind: "keys.overview" },
      { kind: "keys.migrate" },
      {
        kind: "keys.test",
        id: "deepseek-2",
        source: { kind: "deepseek", baseUrl: "https://api.deepseek.com/v1", apiKey: "sk-test-1234" },
      },
      { kind: "keys.test", source: { kind: "openai", baseUrl: "" } },
      {
        kind: "keys.save",
        draft: {
          name: "DeepSeek 官方",
          kind: "deepseek",
          baseUrl: "https://api.deepseek.com/v1",
          apiKey: "sk-test-1234",
          models: [{ id: "deepseek-chat", name: "Chat" }],
        },
        test: { state: "ok", ms: 800, models: ["deepseek-chat"] },
      },
      {
        kind: "keys.save",
        draft: { id: "my-id", name: "X", kind: "gateway", baseUrl: "", models: [] },
      },
      { kind: "keys.remove", id: "my-id" },
      { kind: "keys.tavily", apiKey: null },
      { kind: "keys.tavily", apiKey: "tv-secret-1234" },
      { kind: "keys.exa", apiKey: null },
      { kind: "keys.exa", apiKey: "exa-secret-1234" },
    ];
    for (const request of valid) expect(isKeysRequest(request)).toBe(true);
  });

  it("拒绝未知 kind、大小写 id、空串和超长密钥", () => {
    const invalid: unknown[] = [
      null,
      { kind: "keys.unknown" },
      { kind: "keys.remove", id: "DeepSeek" },
      { kind: "keys.remove", id: "a".repeat(41) },
      { kind: "keys.test", source: { kind: "deepseek", baseUrl: "", apiKey: "" } },
      { kind: "keys.test", source: { kind: "deepseek", baseUrl: "", apiKey: "k".repeat(600) } },
      { kind: "keys.test", source: { kind: "nope", baseUrl: "" } },
      { kind: "keys.test", id: "BadId", source: { kind: "deepseek", baseUrl: "" } },
      { kind: "keys.tavily", apiKey: "" },
      { kind: "keys.tavily", apiKey: "k".repeat(600) },
      { kind: "keys.exa", apiKey: "" },
      { kind: "keys.exa", apiKey: "k".repeat(600) },
    ];
    for (const request of invalid) expect(isKeysRequest(request as Record<string, unknown>)).toBe(false);
  });

  it("校验 save 的名字、模型数量和 test 形状", () => {
    const base = {
      id: "demo",
      name: "演示",
      kind: "openai",
      baseUrl: "https://example.com/v1",
      models: [{ id: "m1" }],
    };
    expect(isKeysRequest({ kind: "keys.save", draft: base })).toBe(true);
    expect(isKeysRequest({ kind: "keys.save", draft: { ...base, name: "" } })).toBe(false);
    expect(isKeysRequest({ kind: "keys.save", draft: { ...base, name: "名".repeat(81) } })).toBe(false);
    expect(
      isKeysRequest({
        kind: "keys.save",
        draft: { ...base, models: Array.from({ length: 201 }, (_, i) => ({ id: `m${i}` })) },
      }),
    ).toBe(false);
    expect(isKeysRequest({ kind: "keys.save", draft: { ...base, models: [{ id: "" }] } })).toBe(false);
    expect(isKeysRequest({ kind: "keys.save", draft: { ...base, models: [{ name: "缺 id" }] } })).toBe(false);
    expect(
      isKeysRequest({ kind: "keys.save", draft: base, test: { state: "great", models: [] } }),
    ).toBe(false);
    expect(
      isKeysRequest({ kind: "keys.save", draft: base, test: { state: "ok", models: [], ms: -1 } }),
    ).toBe(false);
    expect(
      isKeysRequest({ kind: "keys.save", draft: base, test: { state: "ok", models: "m1" } }),
    ).toBe(false);
  });
});

describe("isSetKeysMessage", () => {
  it("接受合法消息，拒绝非白名单键名和非字符串值", () => {
    expect(KEY_ENV_RE.test("XUEGEN_KEY_DEEPSEEK_API_KEY")).toBe(true);
    expect(
      isSetKeysMessage({
        type: "set-keys",
        env: { XUEGEN_KEY_DEEPSEEK_API_KEY: "sk-1", XUEGEN_KEY_TAVILY_API_KEY: "tv-2" },
      }),
    ).toBe(true);
    expect(isSetKeysMessage({ type: "set-keys", env: { PATH: "/usr/bin" } })).toBe(false);
    expect(isSetKeysMessage({ type: "set-keys", env: { XUEGEN_KEY_DEEPSEEK_API_KEY: 42 } })).toBe(false);
    expect(isSetKeysMessage({ type: "other", env: {} })).toBe(false);
    expect(isSetKeysMessage({ type: "set-keys", env: [] })).toBe(false);
    expect(isSetKeysMessage(null)).toBe(false);
  });
});
