import { describe, expect, it, vi } from "vitest";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import {
  applyModel,
  defaultModelOf,
  fillMissingModels,
  pickModelForSession,
  withModelFallback,
} from "./model-control.js";

function fakeSession(model: unknown): { session: AgentSession; setModel: ReturnType<typeof vi.fn> } {
  const setModel = vi.fn(async () => {});
  const session = {
    modelRuntime: {
      getModel: (provider: string, id: string) =>
        provider === "p" && id === "m" ? model : undefined,
    },
    setModel,
  } as unknown as AgentSession;
  return { session, setModel };
}

describe("applyModel", () => {
  it("找到模型就设置并记住，返回 null", async () => {
    const model = { provider: "p", id: "m" };
    const { session, setModel } = fakeSession(model);
    expect(await applyModel(session, "p", "m")).toBeNull();
    expect(setModel).toHaveBeenCalledWith(model, { persist: true });
  });

  it("找不到模型时返回错误文案，不调用 setModel", async () => {
    const { session, setModel } = fakeSession(undefined);
    expect(await applyModel(session, "p", "x")).toBe("找不到模型 p/x");
    expect(setModel).not.toHaveBeenCalled();
  });
});

describe("pickModelForSession", () => {
  const deepseek = { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek V4" };
  const openrouter = { provider: "openrouter", id: "anthropic/claude:beta", name: "Claude Beta" };

  it("默认模型在列表里就用它", () => {
    expect(pickModelForSession([deepseek, openrouter], { provider: "openrouter", id: "anthropic/claude:beta" })).toEqual(openrouter);
  });

  it("默认模型不在列表里就用第一个", () => {
    expect(pickModelForSession([deepseek, openrouter], { provider: "openai", id: "gpt-5" })).toEqual(deepseek);
    expect(pickModelForSession([deepseek, openrouter], { provider: "deepseek", id: "anthropic/claude:beta" })).toEqual(deepseek);
    expect(pickModelForSession([deepseek, openrouter], null)).toEqual(deepseek);
  });

  it("列表为空就不选", () => {
    expect(pickModelForSession([], { provider: "deepseek", id: "deepseek-chat" })).toBeNull();
  });

  it("换一家来源、模型名带冒号或斜杠都能认出默认模型", () => {
    const colon = { provider: "custom", id: "qwen:max", name: "Qwen Max" };
    expect(pickModelForSession([deepseek, colon], { provider: "custom", id: "qwen:max" })).toEqual(colon);
    expect(pickModelForSession([deepseek, openrouter], { provider: "openrouter", id: "anthropic/claude:beta" })).toEqual(openrouter);
  });
});

describe("defaultModelOf", () => {
  it("从会话设置里读默认模型来源和名字", () => {
    const session = {
      settingsManager: {
        getDefaultProvider: () => "openrouter",
        getDefaultModel: () => "anthropic/claude:beta",
      },
    } as unknown as AgentSession;
    expect(defaultModelOf(session)).toEqual({ provider: "openrouter", id: "anthropic/claude:beta" });
  });

  it("没设默认模型或没有会话时返回 null", () => {
    const session = {
      settingsManager: { getDefaultProvider: () => undefined, getDefaultModel: () => undefined },
    } as unknown as AgentSession;
    expect(defaultModelOf(session)).toBeNull();
    expect(defaultModelOf(null)).toBeNull();
  });
});

describe("fillMissingModels", () => {
  function entry(model: unknown, streaming = false) {
    const setModel = vi.fn(async () => {});
    const session = {
      model,
      isStreaming: streaming,
      modelRuntime: {
        getModel: (provider: string, id: string) =>
          provider === "p" && id === "m" ? { provider, id, name: "M" } : undefined,
      },
      setModel,
    } as unknown as AgentSession;
    return { session, setModel };
  }
  const models = [{ provider: "p", id: "m", name: "M" }];

  it("没有模型的会话补选默认模型，不改存着的默认模型", async () => {
    const empty = entry(undefined);
    await fillMissingModels([empty], models, { provider: "p", id: "m" });
    expect(empty.setModel).toHaveBeenCalledWith({ provider: "p", id: "m", name: "M" }, { persist: false });
  });

  it("默认模型不在列表里就补选第一个", async () => {
    const empty = entry(null);
    await fillMissingModels([empty], models, { provider: "other", id: "x" });
    expect(empty.setModel).toHaveBeenCalledWith({ provider: "p", id: "m", name: "M" }, { persist: false });
  });

  it("列表为空时不选任何模型", async () => {
    const empty = entry(null);
    await fillMissingModels([empty], [], { provider: "p", id: "m" });
    expect(empty.setModel).not.toHaveBeenCalled();
  });

  it("已经有模型的会话不动", async () => {
    const existing = entry({ provider: "p", id: "other", name: "Other" });
    await fillMissingModels([existing], models, { provider: "p", id: "m" });
    expect(existing.setModel).not.toHaveBeenCalled();
  });

  it("正在回答的会话不碰", async () => {
    const streaming = entry(null, true);
    await fillMissingModels([streaming], models, { provider: "p", id: "m" });
    expect(streaming.setModel).not.toHaveBeenCalled();
  });
});

describe("withModelFallback", () => {
  const model = { provider: "p", id: "m", name: "M" };

  it("marks the list as swapped when there is a fallback message and models", () => {
    expect(withModelFallback({ models: [model] }, "No models available")).toEqual({
      models: [model],
      swapped: true,
    });
  });

  it("does not mark the list when there are no models", () => {
    expect(withModelFallback({ models: [], reason: "x" }, "No models available")).toEqual({
      models: [],
      reason: "x",
    });
  });

  it("does not mark the list without a fallback message", () => {
    expect(withModelFallback({ models: [model] }, undefined)).toEqual({ models: [model] });
    expect(withModelFallback({ models: [model] }, "")).toEqual({ models: [model] });
  });
});
