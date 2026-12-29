import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { completeSimple } = vi.hoisted(() => ({ completeSimple: vi.fn() }));

vi.mock("@earendil-works/pi-ai/compat", () => ({ completeSimple }));

import { modelComplete, sessionComplete } from "./exercise-complete.js";

interface FakeAuth {
  apiKey?: string;
  baseUrl?: string;
  headers?: Record<string, string | null>;
}

function fakeSession(options: { model?: unknown; auth?: FakeAuth } = {}): AgentSession {
  const model =
    options.model === undefined
      ? { provider: "p", id: "m", api: "openai-completions", baseUrl: "https://old.example" }
      : options.model;
  return {
    model,
    modelRuntime: {
      getAuth: vi.fn().mockResolvedValue({ auth: options.auth ?? {} }),
    },
  } as unknown as AgentSession;
}

beforeEach(() => {
  completeSimple.mockReset();
  completeSimple.mockResolvedValue({ content: [{ type: "text", text: "批改结果" }] });
});

describe("sessionComplete", () => {
  it("uses the auth baseUrl, drops null headers and passes the api key and maxTokens", async () => {
    const session = fakeSession({
      auth: { apiKey: "secret", baseUrl: "https://new.example", headers: { ok: "1", gone: null } },
    });

    const text = await sessionComplete(session)("系统提示", "学生的话");

    expect(text).toBe("批改结果");
    expect(completeSimple).toHaveBeenCalledTimes(1);
    const [model, context, requestOptions] = completeSimple.mock.calls[0] ?? [];
    expect(model).toMatchObject({ provider: "p", id: "m", baseUrl: "https://new.example" });
    expect(context).toMatchObject({ systemPrompt: "系统提示" });
    expect(requestOptions).toMatchObject({ maxTokens: 4096, apiKey: "secret" });
    expect(requestOptions.headers).toEqual({ ok: "1" });
  });

  it("keeps the session model when auth has no baseUrl", async () => {
    const session = fakeSession({ auth: { apiKey: "secret" } });

    await sessionComplete(session)("系统提示", "学生的话");

    const [model] = completeSimple.mock.calls[0] ?? [];
    expect(model).toMatchObject({ baseUrl: "https://old.example" });
  });

  it("throws when the session has no model", async () => {
    const session = fakeSession({ model: null });

    await expect(sessionComplete(session)("系统提示", "学生的话")).rejects.toThrow("没有可用模型");
    expect(completeSimple).not.toHaveBeenCalled();
  });

  it("passes reasoning and maxTokens when asked on a reasoning model", async () => {
    const session = fakeSession({
      model: { provider: "p", id: "m", api: "openai-completions", reasoning: true },
    });

    await sessionComplete(session, { reasoning: "low", maxTokens: 8192 })("系统提示", "学生的话");

    const [, , requestOptions] = completeSimple.mock.calls[0] ?? [];
    expect(requestOptions).toMatchObject({ reasoning: "low", maxTokens: 8192 });
  });

  it("does not pass reasoning when the model does not support thinking", async () => {
    const session = fakeSession({
      model: { provider: "p", id: "m", api: "openai-completions", reasoning: false },
    });

    await sessionComplete(session, { reasoning: "low", maxTokens: 8192 })("系统提示", "学生的话");

    const [, , requestOptions] = completeSimple.mock.calls[0] ?? [];
    expect(requestOptions).not.toHaveProperty("reasoning");
    expect(requestOptions).toMatchObject({ maxTokens: 8192 });
  });

  it("keeps maxTokens 4096 and no reasoning when options are omitted", async () => {
    const session = fakeSession({
      model: { provider: "p", id: "m", api: "openai-completions", reasoning: true },
    });

    await sessionComplete(session)("系统提示", "学生的话");

    const [, , requestOptions] = completeSimple.mock.calls[0] ?? [];
    expect(requestOptions).not.toHaveProperty("reasoning");
    expect(requestOptions).toMatchObject({ maxTokens: 4096 });
  });
});

describe("modelComplete", () => {
  it("calls the explicitly passed model instead of the session model", async () => {
    const session = fakeSession({ model: { provider: "p", id: "main", api: "openai-completions" } });
    const reviewer = {
      provider: "p2",
      id: "review",
      api: "openai-completions",
      baseUrl: "https://r.example",
    } as unknown as NonNullable<AgentSession["model"]>;

    const text = await modelComplete(session, reviewer)("系统提示", "原书");

    expect(text).toBe("批改结果");
    const [model] = completeSimple.mock.calls[0] ?? [];
    expect(model).toMatchObject({ provider: "p2", id: "review", baseUrl: "https://r.example" });
  });

  it("passes options through for the explicitly passed model", async () => {
    const session = fakeSession();
    const reviewer = {
      provider: "p2",
      id: "review",
      api: "openai-completions",
      reasoning: true,
    } as unknown as NonNullable<AgentSession["model"]>;

    await modelComplete(session, reviewer, { reasoning: "low", maxTokens: 8192 })("系统提示", "原书");

    const [, , requestOptions] = completeSimple.mock.calls[0] ?? [];
    expect(requestOptions).toMatchObject({ reasoning: "low", maxTokens: 8192 });
  });
});

describe("modelComplete stopReason errors", () => {
  it("throws the first line of errorMessage and drops later lines", async () => {
    completeSimple.mockResolvedValue({
      content: [],
      stopReason: "error",
      errorMessage: "第一行出错了\n第二行不要\n第三行",
    });
    const session = fakeSession();
    await expect(sessionComplete(session)("系统提示", "学生的话")).rejects.toThrow("第一行出错了");
    try {
      await sessionComplete(session)("系统提示", "学生的话");
    } catch (error) {
      expect((error as Error).message).toBe("第一行出错了");
    }
  });

  it("truncates the line to 200 characters", async () => {
    completeSimple.mockResolvedValue({
      content: [],
      stopReason: "error",
      errorMessage: "错".repeat(260),
    });
    const session = fakeSession();
    try {
      await sessionComplete(session)("系统提示", "学生的话");
      throw new Error("expected throw");
    } catch (error) {
      expect([...(error as Error).message]).toHaveLength(200);
    }
  });

  it("removes sk- tokens and everything after Bearer", async () => {
    completeSimple.mockResolvedValue({
      content: [],
      stopReason: "error",
      errorMessage: "Incorrect key sk-secret-123; Authorization: Bearer tok_abc.def — failed",
    });
    const session = fakeSession();
    try {
      await sessionComplete(session)("系统提示", "学生的话");
      throw new Error("expected throw");
    } catch (error) {
      const message = (error as Error).message;
      expect(message).not.toContain("sk-secret-123");
      expect(message).not.toContain("sk-");
      expect(message).not.toContain("tok_abc.def");
      expect(message).toContain("Incorrect key");
    }
  });

  it("does not throw for ordinary responses without error stopReason", async () => {
    completeSimple.mockResolvedValue({ content: [{ type: "text", text: "好" }], stopReason: "stop" });
    const session = fakeSession();
    await expect(sessionComplete(session)("系统提示", "学生的话")).resolves.toBe("好");
  });
});
