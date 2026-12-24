import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type {
  KeysOverview,
  ProbeResult,
  SourceDraft,
  SourceRow,
} from "@shared/model-sources.js";
import { useKeySources } from "./use-key-sources.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const SOURCE: SourceRow = {
  id: "deepseek",
  name: "DeepSeek 官方",
  kind: "deepseek",
  baseUrl: "https://api.deepseek.com/v1",
  keyTail: "0098",
  keyStored: "keychain",
  test: "ok",
  models: [{ id: "deepseek-chat" }],
};

const OVERVIEW: KeysOverview = {
  available: true,
  sources: [SOURCE],
  tavilyTail: "",
  exaTail: "",
  plainCount: 0,
};

const ok = (data: unknown) => Promise.resolve({ ok: true, data });
const fail = (error: string) => Promise.resolve({ ok: false, code: "script-failed", error });

function callsOf(kind: string): unknown[] {
  return clientMock.data.mock.calls
    .map(([request]) => request as { kind: string })
    .filter((request) => request.kind === kind);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  clientMock.data.mockReset();
});

describe("useKeySources", () => {
  it("挂载时取总览", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      return fail("unexpected");
    });
    const { result } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.overview).toEqual(OVERVIEW));
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.overview" });
    expect(result.current.error).toBeNull();
    expect(result.current.testingId).toBeNull();
    expect(result.current.migrated).toBeNull();
  });

  it("取总览失败时给 error，保留已有总览", async () => {
    let first = true;
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "keys.overview") {
        if (first) {
          first = false;
          return ok(OVERVIEW);
        }
        return fail("读不到");
      }
      return fail("unexpected");
    });
    const { result } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.overview).toEqual(OVERVIEW));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.error).toBe("读不到"));
    expect(result.current.overview).toEqual(OVERVIEW);
  });

  it("首次取总览失败时给 error", async () => {
    clientMock.data.mockImplementation(() => fail("坏了"));
    const { result } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.error).toBe("坏了"));
    expect(result.current.overview).toBeNull();
  });

  it("testRow：期间 testingId 是它，结束后清空并重取总览，请求不带 apiKey", async () => {
    const pending = deferred<{ ok: true; data: ProbeResult }>();
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      if (request.kind === "keys.test") return pending.promise;
      return fail("unexpected");
    });
    const { result } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.overview).toEqual(OVERVIEW));

    let running!: Promise<void>;
    act(() => {
      running = result.current.testRow("deepseek");
    });
    await waitFor(() => expect(result.current.testingId).toBe("deepseek"));

    const testCalls = callsOf("keys.test") as {
      id: string;
      source: Record<string, unknown>;
    }[];
    expect(testCalls).toHaveLength(1);
    expect(testCalls[0]?.id).toBe("deepseek");
    expect(testCalls[0]?.source).toEqual({
      kind: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
    });
    expect(testCalls[0]?.source).not.toHaveProperty("apiKey");

    await act(async () => {
      pending.resolve({ ok: true, data: { state: "ok", ms: 100, models: ["m"] } });
      await running;
    });

    expect(result.current.testingId).toBeNull();
    await waitFor(() => expect(callsOf("keys.overview")).toHaveLength(2));
  });

  it("testRow 失败写 error", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      if (request.kind === "keys.test") return fail("测不了");
      return fail("unexpected");
    });
    const { result } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.overview).toEqual(OVERVIEW));
    await act(async () => {
      await result.current.testRow("deepseek");
    });
    expect(result.current.error).toBe("测不了");
    expect(result.current.testingId).toBeNull();
  });

  it("save 成功用返回的总览替换并返回 true", async () => {
    const next: KeysOverview = { ...OVERVIEW, tavilyTail: "abcd" };
    const draft: SourceDraft = {
      name: "新的",
      kind: "openai",
      baseUrl: "https://x/v1",
      apiKey: "sk-new",
      models: [{ id: "m1" }],
    };
    const probe: ProbeResult = { state: "ok", ms: 200, models: ["m1"] };
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      if (request.kind === "keys.save") return ok(next);
      return fail("unexpected");
    });
    const { result } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.overview).toEqual(OVERVIEW));

    let saved = false;
    await act(async () => {
      saved = await result.current.save(draft, probe);
    });
    expect(saved).toBe(true);
    expect(result.current.overview).toEqual(next);
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.save", draft, test: probe });
  });

  it("save 失败写 error 并返回 false", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      if (request.kind === "keys.save") return fail("存不了");
      return fail("unexpected");
    });
    const draft: SourceDraft = { name: "新的", kind: "openai", baseUrl: "https://x/v1", models: [] };
    const { result } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.overview).toEqual(OVERVIEW));
    let saved = true;
    await act(async () => {
      saved = await result.current.save(draft);
    });
    expect(saved).toBe(false);
    expect(result.current.error).toBe("存不了");
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.save", draft });
  });

  it("remove 成功替换总览，失败写 error", async () => {
    const next: KeysOverview = { ...OVERVIEW, sources: [] };
    let removeOk = true;
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      if (request.kind === "keys.remove") return removeOk ? ok(next) : fail("删不了");
      return fail("unexpected");
    });
    const { result } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.overview).toEqual(OVERVIEW));

    let removed = false;
    await act(async () => {
      removed = await result.current.remove("deepseek");
    });
    expect(removed).toBe(true);
    expect(result.current.overview).toEqual(next);
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.remove", id: "deepseek" });

    removeOk = false;
    await act(async () => {
      removed = await result.current.remove("deepseek");
    });
    expect(removed).toBe(false);
    expect(result.current.error).toBe("删不了");
  });

  it("migrate 后记录搬了几个并换总览", async () => {
    const next: KeysOverview = { ...OVERVIEW, plainCount: 0 };
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      if (request.kind === "keys.migrate") return ok({ moved: ["a", "b"], overview: next });
      return fail("unexpected");
    });
    const { result } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.overview).toEqual(OVERVIEW));
    await act(async () => {
      await result.current.migrate();
    });
    expect(result.current.migrated).toBe(2);
    expect(result.current.overview).toEqual(next);
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.migrate" });
  });

  it("setTavily(null) 发 null，成功替换总览", async () => {
    const next: KeysOverview = { ...OVERVIEW, tavilyTail: "" };
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      if (request.kind === "keys.tavily") return ok(next);
      return fail("unexpected");
    });
    const { result } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.overview).toEqual(OVERVIEW));
    let saved = false;
    await act(async () => {
      saved = await result.current.setTavily(null);
    });
    expect(saved).toBe(true);
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.tavily", apiKey: null });
    expect(result.current.overview).toEqual(next);
  });

  it("setExa(null) 发 null，成功替换总览", async () => {
    const next: KeysOverview = { ...OVERVIEW, exaTail: "" };
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      if (request.kind === "keys.exa") return ok(next);
      return fail("unexpected");
    });
    const { result } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.overview).toEqual(OVERVIEW));
    let saved = false;
    await act(async () => {
      saved = await result.current.setExa(null);
    });
    expect(saved).toBe(true);
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.exa", apiKey: null });
    expect(result.current.overview).toEqual(next);
  });

  it("卸载后回来的测试结果不再改状态", async () => {
    const pending = deferred<{ ok: false; code: string; error: string }>();
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      if (request.kind === "keys.test") return pending.promise;
      return fail("unexpected");
    });
    const { result, unmount } = renderHook(() => useKeySources());
    await waitFor(() => expect(result.current.overview).toEqual(OVERVIEW));
    act(() => {
      void result.current.testRow("deepseek");
    });
    unmount();
    await act(async () => {
      pending.resolve({ ok: false, code: "script-failed", error: "晚了" });
      await Promise.resolve();
    });
    expect(callsOf("keys.overview")).toHaveLength(1);
  });
});
