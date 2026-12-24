import { readFileSync } from "node:fs";
import type { FindDirection, FindPrefer } from "../../shared/canvas-find.js";
import type { FindInput, FindOutput, FindProvider } from "./provider.js";

export const SAMPLE_DELAY_MS = 1200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDirection(value: unknown): value is FindDirection {
  return value === "article" || value === "paper";
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(new Error("找资料取消了"));
  return new Promise((resolve, reject) => {
    function onAbort(): void {
      clearTimeout(timer);
      reject(new Error("找资料取消了"));
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function readSample(path: string): Record<string, unknown> {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`示例资料文件读不出来：${detail}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("示例资料文件不是合法的 JSON");
  }
  if (!isRecord(parsed)) throw new Error("示例资料文件不是合法的 JSON");
  return parsed;
}

interface SampleGroup {
  direction: FindDirection;
  note: string;
  items: unknown[];
}

function groupOf(raw: unknown, fallback: FindDirection, topNote: string): SampleGroup {
  if (Array.isArray(raw)) return { direction: fallback, note: topNote, items: raw };
  if (!isRecord(raw)) return { direction: fallback, note: topNote, items: [] };
  const direction = isDirection(raw.direction) ? raw.direction : fallback;
  const note = typeof raw.note === "string" ? raw.note : topNote;
  const items = Array.isArray(raw.items) ? raw.items : [];
  return { direction, note, items };
}

function autoGroupName(data: Record<string, unknown>): FindDirection {
  if (isDirection(data.auto)) return data.auto;
  if (isDirection(data.direction)) return data.direction;
  return "article";
}

function identifiersOf(item: unknown): string[] {
  if (!isRecord(item)) return [];
  const out: string[] = [];
  for (const key of ["id", "url", "file", "nodeId"]) {
    const value = item[key];
    if (typeof value === "string" && value.trim() !== "") out.push(value.trim());
  }
  return out;
}

function selectGroup(data: Record<string, unknown>, prefer: FindPrefer): SampleGroup {
  const topNote = typeof data.note === "string" ? data.note : "";
  if (prefer !== "auto" && isRecord(data[prefer])) {
    const group = groupOf(data[prefer], prefer, topNote);
    return { ...group, direction: prefer };
  }
  if (prefer !== "auto" && Array.isArray(data[prefer])) {
    return { direction: prefer, note: topNote, items: data[prefer] };
  }
  if (prefer === "auto" && isRecord(data.auto) && Array.isArray(data.auto.items)) {
    return groupOf(data.auto, autoGroupName(data), topNote);
  }
  const name = prefer === "auto" ? autoGroupName(data) : prefer;
  return groupOf(data[name], name, topNote);
}

function filterExcluded(items: unknown[], exclude: readonly string[]): unknown[] {
  if (exclude.length === 0) return items;
  const excluded = new Set(exclude.map((item) => item.trim()).filter((item) => item !== ""));
  return items.filter((item) => !identifiersOf(item).some((id) => excluded.has(id)));
}

export function sampleProvider(path: string): FindProvider {
  return {
    async find(input: FindInput, signal?: AbortSignal): Promise<FindOutput> {
      await sleep(SAMPLE_DELAY_MS, signal);
      const data = readSample(path);
      const group = selectGroup(data, input.prefer);
      return {
        direction: group.direction,
        note: group.note,
        items: filterExcluded(group.items, input.exclude),
      };
    },
  };
}
