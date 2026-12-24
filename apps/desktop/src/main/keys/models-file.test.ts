// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MODELS_FILE,
  inferKind,
  isKeyMarker,
  keyMarker,
  readModelsJson,
  removeProvider,
  slugId,
  upsertProvider,
  writeModelsJson,
  type ModelsJson,
} from "./models-file.js";

const homes: string[] = [];

function tempHome(): string {
  const home = mkdtempSync(join(tmpdir(), "xuegen-keys-"));
  homes.push(home);
  return home;
}

function backupNames(home: string): string[] {
  return readdirSync(home).filter((name) => name.startsWith("models.json.bak-keys-"));
}

afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

describe("models-file", () => {
  it("不存在或乱码时返回空的 providers", () => {
    const home = tempHome();
    expect(readModelsJson(home)).toEqual({ providers: {} });
    writeFileSync(join(home, MODELS_FILE), "not json");
    expect(readModelsJson(home)).toEqual({ providers: {} });
  });

  it("写入后再读相同，第一次写前备份原文件且只备份一次", () => {
    const home = tempHome();
    const original = `${JSON.stringify({ providers: { old: { baseUrl: "x" } } }, null, 2)}\n`;
    writeFileSync(join(home, MODELS_FILE), original);
    const next: ModelsJson = {
      $schema: "https://example.com/schema.json",
      providers: { deepseek: { baseUrl: "https://api.deepseek.com/v1", api: "openai-completions" } },
    };
    writeModelsJson(home, next);
    expect(readModelsJson(home)).toEqual(next);
    const backups = backupNames(home);
    expect(backups).toHaveLength(1);
    expect(readFileSync(join(home, backups[0] ?? ""), "utf8")).toBe(original);
    writeModelsJson(home, { ...next, providers: { ...next.providers, extra: { baseUrl: "y" } } });
    expect(backupNames(home)).toHaveLength(1);
  });

  it("upsertProvider 保留未知字段和旧模型字段，不改入参", () => {
    const data: ModelsJson = {
      providers: {
        deepseek: {
          baseUrl: "a",
          api: "openai-completions",
          apiKey: "sk-plain",
          headers: { x: "1" },
          models: [{ id: "m1", reasoning: true, contextWindow: 64000 }],
        },
      },
    };
    const snapshot = structuredClone(data);
    const next = upsertProvider(data, "deepseek", {
      name: "DeepSeek 官方",
      kind: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
      models: [{ id: "m1", name: "M 1" }, { id: "m2" }],
    });
    expect(data).toEqual(snapshot);
    const provider = next.providers?.deepseek;
    expect(provider?.headers).toEqual({ x: "1" });
    expect(provider?.baseUrl).toBe("https://api.deepseek.com/v1");
    expect(provider?.api).toBe("openai-completions");
    expect(provider?.apiKey).toBe(keyMarker("deepseek"));
    expect(provider?.models).toEqual([
      { id: "m1", reasoning: true, contextWindow: 64000, name: "M 1" },
      { id: "m2" },
    ]);
  });

  it("removeProvider 只去掉指定来源并保留顶层未知字段", () => {
    const data: ModelsJson = {
      $schema: "keep-me",
      providers: {
        a: { baseUrl: "https://a.example" },
        b: { baseUrl: "https://b.example" },
      },
    };
    const next = removeProvider(data, "a");
    expect(next.$schema).toBe("keep-me");
    expect(next.providers).toEqual({ b: { baseUrl: "https://b.example" } });
    expect(data.providers?.a).toBeDefined();
  });

  it("slugId 生成合法且不重复的 id", () => {
    expect(slugId("DeepSeek 官方", [])).toBe("deepseek");
    expect(slugId("WorkBuddy 网关", ["workbuddy"])).toBe("workbuddy-2");
    expect(slugId("中转", [])).toBe("source");
    expect(slugId("中转", ["source", "source-2"])).toBe("source-3");
    expect(slugId("Exa", [])).toBe("exa-2");
    expect(slugId("Tavily", [])).toBe("tavily-2");
    expect(slugId("exa", ["exa-2"])).toBe("exa-3");
  });

  it("inferKind 按 api 和主机名判断类型", () => {
    expect(inferKind({ api: "anthropic-messages", baseUrl: "https://api.anthropic.com" })).toBe("anthropic");
    expect(inferKind({ baseUrl: "http://127.0.0.1:7864/v1" })).toBe("gateway");
    expect(inferKind({ baseUrl: "http://localhost:7864/v1" })).toBe("gateway");
    expect(inferKind({ baseUrl: "http://[::1]:7864/v1" })).toBe("gateway");
    expect(inferKind({ baseUrl: "https://api.deepseek.com/v1" })).toBe("deepseek");
    expect(inferKind({ baseUrl: "https://example.com/v1" })).toBe("openai");
    expect(inferKind({ baseUrl: "not a url" })).toBe("openai");
  });

  it("inferKind 没有 baseUrl 时按 id 推断类型", () => {
    expect(inferKind({ apiKey: "$X" }, "deepseek")).toBe("deepseek");
    expect(inferKind({}, "anthropic")).toBe("anthropic");
    expect(inferKind({ baseUrl: "" }, "deepseek")).toBe("deepseek");
    expect(inferKind({}, "other")).toBe("openai");
  });

  it("keyMarker 生成占位并只认完全相同的值", () => {
    expect(keyMarker("deepseek")).toBe("$XUEGEN_KEY_DEEPSEEK_API_KEY");
    expect(isKeyMarker("deepseek", "$XUEGEN_KEY_DEEPSEEK_API_KEY")).toBe(true);
    expect(isKeyMarker("deepseek", "sk-plain")).toBe(false);
    expect(isKeyMarker("deepseek", undefined)).toBe(false);
  });
});
