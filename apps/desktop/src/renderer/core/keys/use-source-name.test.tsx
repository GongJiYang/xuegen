import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import type { KeysOverview, SourceRow } from "@shared/model-sources.js";
import { useSourceName } from "./use-source-name.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const SOURCE: SourceRow = {
  id: "deepseek",
  name: "我的 DeepSeek",
  kind: "deepseek",
  baseUrl: "https://api.deepseek.com/v1",
  keyTail: "0098",
  keyStored: "keychain",
  test: "ok",
  models: [],
};

const OVERVIEW: KeysOverview = {
  available: true,
  sources: [SOURCE],
  tavilyTail: "",
  exaTail: "",
  plainCount: 0,
};

beforeEach(() => {
  clientMock.data.mockReset();
});

describe("useSourceName", () => {
  it("prefers the name saved in keys.overview", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: OVERVIEW });
    const { result } = renderHook(() => useSourceName("deepseek"));
    expect(result.current).toBe("DeepSeek 官方");
    await waitFor(() => expect(result.current).toBe("我的 DeepSeek"));
  });

  it("keeps the default name when the overview cannot be read", async () => {
    clientMock.data.mockResolvedValue({ ok: false, code: "x", error: "x" });
    const { result } = renderHook(() => useSourceName("deepseek"));
    await waitFor(() => expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.overview" }));
    expect(result.current).toBe("DeepSeek 官方");
  });

  it("falls back to the provider id for an unknown source", async () => {
    clientMock.data.mockResolvedValue({ ok: false, code: "x", error: "x" });
    const { result } = renderHook(() => useSourceName("my-gateway"));
    expect(result.current).toBe("my-gateway");
  });

  it("returns null and asks for nothing without a provider", () => {
    const { result } = renderHook(() => useSourceName(undefined));
    expect(result.current).toBeNull();
    expect(clientMock.data).not.toHaveBeenCalled();
  });

  it("does not update after unmount", async () => {
    let resolve!: (value: { ok: true; data: KeysOverview }) => void;
    clientMock.data.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { unmount } = renderHook(() => useSourceName("deepseek"));
    unmount();
    resolve({ ok: true, data: OVERVIEW });
    await Promise.resolve();
    expect(clientMock.data).toHaveBeenCalledTimes(1);
  });
});
