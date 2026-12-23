import { URL_NOT_ALLOWED, assertUrlAllowed, normalizeArxivUrl, type UrlLookup } from "./url-check.js";

export const MAX_REDIRECTS = 5;
export const URL_TIMEOUT_MS = 30_000;
export const MAX_URL_BYTES = 100 * 1024 * 1024;
export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

export interface FetchResponseLike {
  status: number;
  headers: { get(name: string): string | null };
  body?: ReadableStream<Uint8Array> | null;
  arrayBuffer?: () => Promise<ArrayBuffer>;
  text?: () => Promise<string>;
}

export type FetchLike = (
  input: string,
  init: {
    method: "GET";
    headers: Record<string, string>;
    redirect: "manual";
    signal: AbortSignal;
    credentials: "omit";
  },
) => Promise<FetchResponseLike>;

export interface FetchUrlOptions {
  fetch?: FetchLike;
  lookup?: UrlLookup;
  clock?: () => number;
}

export interface FetchedUrl {
  url: string;
  finalUrl: string;
  contentType: string;
  bytes: Buffer;
}

async function readLimited(response: FetchResponseLike): Promise<Buffer> {
  const declared = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_URL_BYTES) {
    throw new Error("这个网址的内容太大（超过 100 MB）");
  }
  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value === undefined) continue;
      total += value.byteLength;
      if (total > MAX_URL_BYTES) {
        try {
          await reader.cancel();
        } catch {
          void 0;
        }
        throw new Error("这个网址的内容太大（超过 100 MB）");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total);
  }
  if (typeof response.arrayBuffer === "function") {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength > MAX_URL_BYTES) {
      throw new Error("这个网址的内容太大（超过 100 MB）");
    }
    return buffer;
  }
  if (typeof response.text === "function") {
    const buffer = Buffer.from(await response.text(), "utf8");
    if (buffer.byteLength > MAX_URL_BYTES) {
      throw new Error("这个网址的内容太大（超过 100 MB）");
    }
    return buffer;
  }
  return Buffer.alloc(0);
}

function isRedirect(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

function timeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "TimeoutError" || error.name === "AbortError";
}

export async function fetchUrl(rawUrl: string, options: FetchUrlOptions = {}): Promise<FetchedUrl> {
  const original = rawUrl.trim();
  const fetchImpl = options.fetch ?? (globalThis.fetch as unknown as FetchLike);
  const clock = options.clock ?? Date.now;
  const deadline = clock() + URL_TIMEOUT_MS;
  let current = normalizeArxivUrl(original);
  let hops = 0;
  for (;;) {
    const url = await assertUrlAllowed(current, options.lookup);
    const remaining = deadline - clock();
    if (remaining <= 0) throw new Error("打不开这个网址：超时");
    const headers = {
      "User-Agent": BROWSER_USER_AGENT,
      Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8",
    };
    let response: FetchResponseLike;
    try {
      response = await fetchImpl(url.toString(), {
        method: "GET",
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(remaining),
        credentials: "omit",
      });
    } catch (error) {
      if (timeoutError(error)) throw new Error("打不开这个网址：超时");
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`打不开这个网址：${message}`);
    }
    if (isRedirect(response.status)) {
      const location = response.headers.get("location");
      if (location === null || location === "") throw new Error("打不开这个网址：重定向没有目标");
      if (hops >= MAX_REDIRECTS) {
        throw new Error(`${URL_NOT_ALLOWED}（重定向超过 ${MAX_REDIRECTS} 跳）`);
      }
      hops += 1;
      current = normalizeArxivUrl(new URL(location, url).toString());
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`打不开这个网址：HTTP ${response.status}`);
    }
    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
    const bytes = await readLimited(response);
    return { url: original, finalUrl: url.toString(), contentType, bytes };
  }
}
