// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { fetchUrl, MAX_REDIRECTS } from "./fetch-url.js";

const publicLookup = () => Promise.resolve(["93.184.216.34"]);

describe("fetchUrl", () => {
  it("uses a browser UA, no cookies or credentials, manual redirects and rechecks every hop", async () => {
    const calls: { url: string; init: Record<string, unknown> }[] = [];
    const fakeFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init: init as Record<string, unknown> });
      if (url === "https://example.com/start") {
        return new Response(null, { status: 302, headers: { location: "https://example.com/next" } });
      }
      return new Response("hello", { status: 200, headers: { "content-type": "text/html" } });
    });
    const result = await fetchUrl("https://example.com/start", {
      fetch: fakeFetch as unknown as typeof fetch,
      lookup: publicLookup,
    });
    expect(result.bytes.toString("utf8")).toBe("hello");
    expect(calls.map((call) => call.url)).toEqual(["https://example.com/start", "https://example.com/next"]);
    for (const call of calls) {
      const headers = call.init.headers as Record<string, string>;
      expect(headers["User-Agent"]).toContain("Mozilla/5.0");
      expect(Object.keys(headers).some((key) => key.toLowerCase() === "cookie")).toBe(false);
      expect(Object.keys(headers).some((key) => key.toLowerCase() === "authorization")).toBe(false);
      expect(call.init.redirect).toBe("manual");
      expect(call.init.credentials).toBe("omit");
      expect(call.init.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("rejects a redirect to a private address before fetching it", async () => {
    const fakeFetch = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: "http://127.0.0.1/secret" } }),
    );
    await expect(
      fetchUrl("https://example.com/start", {
        fetch: fakeFetch as unknown as typeof fetch,
        lookup: publicLookup,
      }),
    ).rejects.toThrow("这个网址不能放");
    expect(fakeFetch).toHaveBeenCalledTimes(1);
  });

  it("allows at most 5 redirects", async () => {
    let count = 0;
    const fakeFetch = vi.fn(async () => {
      count += 1;
      return new Response(null, { status: 302, headers: { location: `https://example.com/hop${count}` } });
    });
    await expect(
      fetchUrl("https://example.com/start", {
        fetch: fakeFetch as unknown as typeof fetch,
        lookup: publicLookup,
      }),
    ).rejects.toThrow("这个网址不能放");
    expect(fakeFetch).toHaveBeenCalledTimes(MAX_REDIRECTS + 1);
  });

  it("converts arXiv abs links to pdf before fetching", async () => {
    const fakeFetch = vi.fn(async (_input: string, _init?: RequestInit) => new Response("%PDF-1.4", { status: 200 }));
    const result = await fetchUrl("https://arxiv.org/abs/1234.5678", {
      fetch: fakeFetch as unknown as typeof fetch,
      lookup: publicLookup,
    });
    expect(fakeFetch.mock.calls[0]?.[0]).toBe("https://arxiv.org/pdf/1234.5678");
    expect(result.bytes.toString("utf8")).toBe("%PDF-1.4");
  });

  it("refuses bodies over the size limit", async () => {
    const fakeFetch = vi.fn(
      async () =>
        new Response("small", {
          status: 200,
          headers: { "content-length": String(100 * 1024 * 1024 + 1) },
        }),
    );
    await expect(
      fetchUrl("https://example.com/big", {
        fetch: fakeFetch as unknown as typeof fetch,
        lookup: publicLookup,
      }),
    ).rejects.toThrow("太大");
  });
});
