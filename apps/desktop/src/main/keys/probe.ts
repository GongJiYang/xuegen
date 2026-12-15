import type { ProbeResult, SourceKind } from "../../shared/model-sources.js";

export interface ProbeInput {
  kind: SourceKind;
  baseUrl: string;
  apiKey: string;
}

export type FetchLike = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<{ status: number; json(): Promise<unknown> }>;

function normalizeBase(baseUrl: string): string | null {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return trimmed;
  } catch {
    return null;
  }
}

function readModelIds(body: unknown): string[] {
  if (!body || typeof body !== "object" || Array.isArray(body)) return [];
  const data = (body as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  const ids: string[] = [];
  for (const item of data) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const id = (item as { id?: unknown }).id;
    if (typeof id !== "string") continue;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

export async function probeSource(
  input: ProbeInput,
  fetchImpl: FetchLike,
  clock: () => number = () => performance.now(),
  timeoutMs = 8000,
): Promise<ProbeResult> {
  const base = normalizeBase(input.baseUrl);
  if (base === null) return { state: "error", models: [] };
  const anthropic = input.kind === "anthropic";
  const url = anthropic ? `${base}/v1/models` : `${base}/models`;
  const headers: Record<string, string> = anthropic
    ? { "x-api-key": input.apiKey, "anthropic-version": "2023-06-01" }
    : { Authorization: `Bearer ${input.apiKey}` };
  const started = clock();
  let response: { status: number; json(): Promise<unknown> };
  try {
    response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    return { state: "unreachable", models: [] };
  }
  const ms = Math.round(clock() - started);
  const status = response.status;
  if (status >= 200 && status <= 299) {
    let models: string[] = [];
    try {
      models = readModelIds(await response.json());
    } catch {
      models = [];
    }
    return { state: "ok", ms, models };
  }
  if (status === 401 || status === 403) return { state: "auth", ms, models: [] };
  if (status === 404) return { state: "ok", ms, models: [] };
  return { state: "error", ms, models: [] };
}
