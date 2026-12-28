import { describe, expect, it, vi } from "vitest";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { applyModel, withModelFallback } from "./model-control.js";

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
