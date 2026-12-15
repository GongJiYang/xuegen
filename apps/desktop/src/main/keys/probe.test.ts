// @vitest-environment node
import { describe, expect, it } from "vitest";
import { probeSource, type FetchLike } from "./probe.js";

interface Call {
  url: string;
  headers: Record<string, string>;
}

function fakeFetch(
  status: number,
  body: unknown,
  calls: Call[],
  options: { jsonError?: boolean } = {},
): FetchLike {
  return async (url, init) => {
    calls.push({ url, headers: init.headers });
    return {
      status,
      json: async () => {
        if (options.jsonError) throw new Error("bad json");
        return body;
      },
    };
  };
}

function rejectingFetch(calls: Call[]): FetchLike {
  return async (url, init) => {
    calls.push({ url, headers: init.headers });
    throw new Error("connect refused");
  };
}

function clockOf(...values: number[]): () => number {
  let index = 0;
  return () => values[index++] ?? values[values.length - 1] ?? 0;
}

describe("probe", () => {
  it("openai 类拼 /models 并带 Bearer 头，去重后按顺序返回模型", async () => {
    const calls: Call[] = [];
    const fetchImpl = fakeFetch(
      200,
      { data: [{ id: "a" }, { id: "b" }, { id: "a" }, { x: 1 }] },
      calls,
    );
    const result = await probeSource(
      { kind: "openai", baseUrl: "https://x.test/v1/", apiKey: "k" },
      fetchImpl,
      clockOf(100, 350),
    );
    expect(calls).toEqual([
      { url: "https://x.test/v1/models", headers: { Authorization: "Bearer k" } },
    ]);
    expect(result).toEqual({ state: "ok", ms: 250, models: ["a", "b"] });
  });

  it("anthropic 类拼 /v1/models 并带 x-api-key 与 anthropic-version", async () => {
    const calls: Call[] = [];
    const fetchImpl = fakeFetch(200, { data: [{ id: "claude" }] }, calls);
    const result = await probeSource(
      { kind: "anthropic", baseUrl: "https://y.test/anthropic", apiKey: "sk-ant" },
      fetchImpl,
      clockOf(0, 12),
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://y.test/anthropic/v1/models");
    expect(calls[0]?.headers).toEqual({
      "x-api-key": "sk-ant",
      "anthropic-version": "2023-06-01",
    });
    expect(result).toEqual({ state: "ok", ms: 12, models: ["claude"] });
  });

  it("按状态码分类：401/403 是 auth，404 是空 ok，500 是 error", async () => {
    const input = { kind: "openai" as const, baseUrl: "https://x.test", apiKey: "k" };
    const calls: Call[] = [];
    expect(await probeSource(input, fakeFetch(401, {}, calls), clockOf(0, 5))).toEqual({
      state: "auth",
      ms: 5,
      models: [],
    });
    expect(await probeSource(input, fakeFetch(403, {}, calls), clockOf(0, 5))).toEqual({
      state: "auth",
      ms: 5,
      models: [],
    });
    expect(await probeSource(input, fakeFetch(404, {}, calls), clockOf(0, 5))).toEqual({
      state: "ok",
      ms: 5,
      models: [],
    });
    expect(await probeSource(input, fakeFetch(500, {}, calls), clockOf(0, 5))).toEqual({
      state: "error",
      ms: 5,
      models: [],
    });
  });

  it("fetch 抛错是无 ms 的 unreachable，json() 抛错是空列表的 ok", async () => {
    const input = { kind: "openai" as const, baseUrl: "https://x.test", apiKey: "k" };
    const calls: Call[] = [];
    const unreachable = await probeSource(input, rejectingFetch(calls), clockOf(10, 90));
    expect(unreachable).toEqual({ state: "unreachable", models: [] });
    expect("ms" in unreachable).toBe(false);
    expect(calls[0]?.url).toBe("https://x.test/models");

    const badJson = await probeSource(
      input,
      fakeFetch(200, null, calls, { jsonError: true }),
      clockOf(10, 40),
    );
    expect(badJson).toEqual({ state: "ok", ms: 30, models: [] });

    const badShape = await probeSource(input, fakeFetch(200, { data: "nope" }, calls), clockOf(0, 3));
    expect(badShape).toEqual({ state: "ok", ms: 3, models: [] });
  });

  it("非法地址直接 error，不调用 fetch", async () => {
    const calls: Call[] = [];
    for (const baseUrl of ["", "   ", "ftp://a", "not a url"]) {
      const result = await probeSource(
        { kind: "openai", baseUrl, apiKey: "k" },
        fakeFetch(200, {}, calls),
        clockOf(0, 1),
      );
      expect(result).toEqual({ state: "error", models: [] });
    }
    expect(calls).toHaveLength(0);
  });

  it("任何返回结果里都不包含密钥", async () => {
    const secret = "sk-very-secret-9988";
    const input = { kind: "openai" as const, baseUrl: "https://x.test", apiKey: secret };
    const calls: Call[] = [];
    const results = [
      await probeSource(input, fakeFetch(200, { data: [{ id: "m" }] }, calls), clockOf(0, 1)),
      await probeSource(input, fakeFetch(401, {}, calls), clockOf(0, 1)),
      await probeSource(input, fakeFetch(500, {}, calls), clockOf(0, 1)),
      await probeSource(input, rejectingFetch(calls), clockOf(0, 1)),
    ];
    for (const result of results) {
      expect(JSON.stringify(result)).not.toContain(secret);
    }
  });
});
