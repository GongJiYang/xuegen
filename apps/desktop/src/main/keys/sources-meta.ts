import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ProbeResult, SourceKind, SourceMeta, TestState } from "../../shared/model-sources.js";

export const SOURCES_FILE = "sources.json";

const KINDS: readonly SourceKind[] = ["deepseek", "openai", "anthropic", "gateway"];
const TEST_STATES: readonly TestState[] = ["ok", "auth", "unreachable", "error", "untested"];

function isKind(value: unknown): value is SourceKind {
  return typeof value === "string" && KINDS.some((kind) => kind === value);
}

function isTestState(value: unknown): value is TestState {
  return typeof value === "string" && TEST_STATES.some((state) => state === value);
}

function parseMeta(value: unknown): SourceMeta | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  if (typeof raw.name !== "string") return undefined;
  if (!isKind(raw.kind)) return undefined;
  if (!isTestState(raw.test)) return undefined;
  const meta: SourceMeta = { name: raw.name, kind: raw.kind, test: raw.test };
  if (typeof raw.testedAt === "string") meta.testedAt = raw.testedAt;
  if (typeof raw.ms === "number") meta.ms = raw.ms;
  return meta;
}

export function readSourcesMeta(home: string): Record<string, SourceMeta> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(home, SOURCES_FILE), "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const meta: Record<string, SourceMeta> = {};
    for (const [id, value] of Object.entries(parsed)) {
      const entry = parseMeta(value);
      if (entry) meta[id] = entry;
    }
    return meta;
  } catch {
    return {};
  }
}

export function writeSourcesMeta(home: string, meta: Record<string, SourceMeta>): void {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const target = join(home, SOURCES_FILE);
  const temp = `${target}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(meta, null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, target);
}

export function recordTest(
  meta: Record<string, SourceMeta>,
  id: string,
  result: ProbeResult,
  now: Date,
): Record<string, SourceMeta> {
  const existing = meta[id];
  if (!existing) return meta;
  const updated: SourceMeta = {
    ...existing,
    test: result.state,
    testedAt: now.toISOString(),
  };
  if (result.ms !== undefined) updated.ms = result.ms;
  else delete updated.ms;
  return { ...meta, [id]: updated };
}
