import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ProbeResult, SourceRow } from "@shared/model-sources.js";
import { useKeyForm } from "./use-key-form.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const ROW: SourceRow = {
  id: "deepseek",
  name: "DeepSeek 官方",
  kind: "deepseek",
  baseUrl: "https://api.deepseek.com/v1",
  keyTail: "0098",
  keyStored: "keychain",
  test: "ok",
  models: [
    { id: "deepseek-chat", name: "DeepSeek Chat" },
    { id: "deepseek-reasoner", name: "DeepSeek Reasoner" },
  ],
};

const ok = (data: ProbeResult) => Promise.resolve({ ok: true, data });
const fail = (error: string) => Promise.resolve({ ok: false, code: "script-failed", error });

beforeEach(() => {
  clientMock.data.mockReset();
});

describe("useKeyForm", () => {
  it("新建时取 DeepSeek 预设", () => {
    const { result } = renderHook(() => useKeyForm(null));
    expect(result.current.kind).toBe("deepseek");
    expect(result.current.name).toBe("DeepSeek 官方");
    expect(result.current.baseUrl).toBe("https://api.deepseek.com/v1");
    expect(result.current.apiKey).toBe("");
    expect(result.current.options).toEqual([]);
    expect(result.current.checked.size).toBe(0);
    expect(result.current.editing).toBe(false);
    expect(result.current.probe).toBeNull();
    expect(result.current.probing).toBe(false);
    expect(result.current.manual).toBe("");
  });

  it("改模式取这一行的值并全勾上", () => {
    const { result } = renderHook(() => useKeyForm(ROW));
    expect(result.current.kind).toBe("deepseek");
    expect(result.current.name).toBe("DeepSeek 官方");
    expect(result.current.baseUrl).toBe("https://api.deepseek.com/v1");
    expect(result.current.apiKey).toBe("");
    expect(result.current.options).toEqual(["deepseek-chat", "deepseek-reasoner"]);
    expect([...result.current.checked].sort()).toEqual(["deepseek-chat", "deepseek-reasoner"]);
    expect(result.current.editing).toBe(true);
  });

  it("换类型：没改过的名字和地址跟着换", () => {
    const { result } = renderHook(() => useKeyForm(null));
    act(() => result.current.setKind("gateway"));
    expect(result.current.kind).toBe("gateway");
    expect(result.current.name).toBe("本机网关");
    expect(result.current.baseUrl).toBe("http://127.0.0.1:7864/v1");
  });

  it("先手改名字再换类型：名字不动、地址换", () => {
    const { result } = renderHook(() => useKeyForm(null));
    act(() => result.current.setName("我的网关"));
    act(() => result.current.setKind("gateway"));
    expect(result.current.name).toBe("我的网关");
    expect(result.current.baseUrl).toBe("http://127.0.0.1:7864/v1");
  });

  it("换到 openai：预设地址为空就清空", () => {
    const { result } = renderHook(() => useKeyForm(null));
    act(() => result.current.setKind("openai"));
    expect(result.current.name).toBe("OpenAI 兼容");
    expect(result.current.baseUrl).toBe("");
  });

  it("换类型会清掉之前的测试结果", async () => {
    clientMock.data.mockResolvedValue(ok({ state: "ok", ms: 100, models: ["a"] }));
    const { result } = renderHook(() => useKeyForm(null));
    await act(async () => {
      await result.current.test();
    });
    expect(result.current.probe).not.toBeNull();
    act(() => result.current.setKind("gateway"));
    expect(result.current.probe).toBeNull();
  });

  it("test 成功：追加模型、新建时默认勾第一个、请求带 apiKey", async () => {
    clientMock.data.mockResolvedValue(ok({ state: "ok", ms: 800, models: ["a", "b"] }));
    const { result } = renderHook(() => useKeyForm(null));
    act(() => result.current.setApiKey("  sk-test  "));
    await act(async () => {
      await result.current.test();
    });
    expect(result.current.options).toEqual(["a", "b"]);
    expect([...result.current.checked]).toEqual(["a"]);
    expect(result.current.probe).toEqual({ state: "ok", ms: 800, models: ["a", "b"] });
    expect(result.current.probing).toBe(false);
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "keys.test",
      source: {
        kind: "deepseek",
        baseUrl: "https://api.deepseek.com/v1",
        apiKey: "sk-test",
      },
    });
  });

  it("改模式 test 带 id，不带空 apiKey", async () => {
    clientMock.data.mockResolvedValue(ok({ state: "ok", ms: 300, models: ["deepseek-chat", "new-one"] }));
    const { result } = renderHook(() => useKeyForm(ROW));
    await act(async () => {
      await result.current.test();
    });
    expect(result.current.options).toEqual(["deepseek-chat", "deepseek-reasoner", "new-one"]);
    expect([...result.current.checked].sort()).toEqual(["deepseek-chat", "deepseek-reasoner"]);
    const request = clientMock.data.mock.calls[0]?.[0] as {
      id?: string;
      source: Record<string, unknown>;
    };
    expect(request.id).toBe("deepseek");
    expect(request.source).toEqual({
      kind: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
    });
    expect(request.source).not.toHaveProperty("apiKey");
  });

  it("test 失败：probe 变成 error", async () => {
    clientMock.data.mockResolvedValue(fail("连不上"));
    const { result } = renderHook(() => useKeyForm(null));
    await act(async () => {
      await result.current.test();
    });
    expect(result.current.probe).toEqual({ state: "error", models: [] });
    expect(result.current.probing).toBe(false);
  });

  it("addManual 去重并勾上，清空输入框", () => {
    const { result } = renderHook(() => useKeyForm(null));
    act(() => result.current.setManual("  custom-1  "));
    act(() => result.current.addManual());
    expect(result.current.options).toEqual(["custom-1"]);
    expect(result.current.checked.has("custom-1")).toBe(true);
    expect(result.current.manual).toBe("");

    act(() => result.current.toggle("custom-1"));
    expect(result.current.checked.has("custom-1")).toBe(false);
    act(() => result.current.setManual("custom-1"));
    act(() => result.current.addManual());
    expect(result.current.options).toEqual(["custom-1"]);
    expect(result.current.checked.has("custom-1")).toBe(true);

    act(() => result.current.setManual("   "));
    act(() => result.current.addManual());
    expect(result.current.options).toEqual(["custom-1"]);
  });

  it("toggle 勾上再取消", () => {
    const { result } = renderHook(() => useKeyForm(ROW));
    act(() => result.current.toggle("deepseek-chat"));
    expect(result.current.checked.has("deepseek-chat")).toBe(false);
    act(() => result.current.toggle("deepseek-chat"));
    expect(result.current.checked.has("deepseek-chat")).toBe(true);
  });

  it("canSave：名字空不能存", () => {
    const { result } = renderHook(() => useKeyForm(null));
    act(() => result.current.setName(""));
    act(() => result.current.setBaseUrl("https://x/v1"));
    act(() => result.current.setApiKey("sk"));
    act(() => result.current.setManual("m1"));
    act(() => result.current.addManual());
    expect(result.current.canSave).toBe(false);
  });

  it("canSave：地址空不能存", () => {
    const { result } = renderHook(() => useKeyForm(null));
    act(() => result.current.setName("N"));
    act(() => result.current.setBaseUrl(""));
    act(() => result.current.setApiKey("sk"));
    act(() => result.current.setManual("m1"));
    act(() => result.current.addManual());
    expect(result.current.canSave).toBe(false);
  });

  it("canSave：新建没填密钥不能存，改模式空密钥可以", () => {
    const fresh = renderHook(() => useKeyForm(null));
    act(() => fresh.result.current.setName("N"));
    act(() => fresh.result.current.setBaseUrl("https://x/v1"));
    act(() => fresh.result.current.setManual("m1"));
    act(() => fresh.result.current.addManual());
    expect(fresh.result.current.canSave).toBe(false);

    const edit = renderHook(() => useKeyForm(ROW));
    expect(edit.result.current.apiKey).toBe("");
    expect(edit.result.current.canSave).toBe(true);
  });

  it("canSave：没勾模型不能存", () => {
    const { result } = renderHook(() => useKeyForm(null));
    act(() => result.current.setName("N"));
    act(() => result.current.setBaseUrl("https://x/v1"));
    act(() => result.current.setApiKey("sk"));
    expect(result.current.canSave).toBe(false);
  });

  it("draft：改模式保留模型 name，密钥去空格", () => {
    const { result } = renderHook(() => useKeyForm(ROW));
    act(() => result.current.toggle("deepseek-reasoner"));
    act(() => result.current.setApiKey("  sk-new  "));
    const draft = result.current.draft();
    expect(draft).toEqual({
      id: "deepseek",
      name: "DeepSeek 官方",
      kind: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
      apiKey: "sk-new",
      models: [{ id: "deepseek-chat", name: "DeepSeek Chat" }],
    });
  });

  it("draft：新建不带 id 和空密钥，手填模型没 name", () => {
    const { result } = renderHook(() => useKeyForm(null));
    act(() => result.current.setName("  新的  "));
    act(() => result.current.setBaseUrl(" https://x/v1 "));
    act(() => result.current.setManual("m1"));
    act(() => result.current.addManual());
    const draft = result.current.draft();
    expect(draft).toEqual({
      name: "新的",
      kind: "deepseek",
      baseUrl: "https://x/v1",
      models: [{ id: "m1" }],
    });
  });
});
