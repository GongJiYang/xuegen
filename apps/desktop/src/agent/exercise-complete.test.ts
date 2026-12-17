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
});
