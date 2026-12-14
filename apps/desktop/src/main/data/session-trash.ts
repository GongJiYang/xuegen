import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import type { DataResponse } from "../../shared/data-protocol.js";
import type { SessionTrashEntry, SessionTrashRequest } from "../../shared/session-trash.js";
import { isOwnSessionFile } from "../../agent/session-file.js";
import { isOwnSessionDir, summarizeSession } from "./sessions.js";

export const TRASH_DIR = ".trash";
export const TRASH_DAYS = 30;

const DAY_MS = 86_400_000;

interface TrashMeta {
  trashedAt: string;
  from: string;
}

export interface TrashResult {
  ok: boolean;
  file: string;
}

function trashDirOf(file: string): string {
  return join(dirname(resolve(file)), TRASH_DIR);
}

function metaPathOf(file: string): string {
  return `${file}.json`;
}

function inTrash(file: string): boolean {
  return resolve(file).split(sep).includes(TRASH_DIR);
}

function readMeta(file: string): TrashMeta | null {
  let meta: unknown;
  try {
    meta = JSON.parse(readFileSync(metaPathOf(file), "utf8"));
  } catch {
    return null;
  }
  if (typeof meta !== "object" || meta === null) return null;
  const { trashedAt, from } = meta as { trashedAt?: unknown; from?: unknown };
  if (typeof trashedAt !== "string" || typeof from !== "string") return null;
  return Number.isNaN(Date.parse(trashedAt)) ? null : { trashedAt, from };
}

function daysLeftOf(trashedAt: string, now: Date): number {
  const elapsed = Math.floor((now.getTime() - Date.parse(trashedAt)) / DAY_MS);
  return Math.max(0, TRASH_DAYS - elapsed);
}

function titleOf(file: string, text: string): string {
  const meta = summarizeSession(file, text);
  const line = (meta?.pin ?? meta?.firstUser ?? "").split("\n", 1)[0]?.trim() ?? "";
  return line === "" ? basename(file) : line;
}

function restoredPath(from: string): string {
  if (!existsSync(from)) return from;
  const stem = from.endsWith(".jsonl") ? from.slice(0, -".jsonl".length) : from;
  let candidate = `${stem}-restored.jsonl`;
  for (let count = 2; existsSync(candidate); count += 1) candidate = `${stem}-restored-${count}.jsonl`;
  return candidate;
}

export function trashSession(home: string, file: string): TrashResult {
  const target = resolve(file);
  if (!isOwnSessionFile(home, target) || inTrash(target)) return { ok: false, file: target };
  const trashed = join(trashDirOf(target), basename(target));
  mkdirSync(trashDirOf(target), { recursive: true });
  renameSync(target, trashed);
  const meta: TrashMeta = { trashedAt: new Date().toISOString(), from: target };
  writeFileSync(metaPathOf(trashed), JSON.stringify(meta));
  return { ok: true, file: trashed };
}

export function listTrash(home: string, current: string, now: Date = new Date()): SessionTrashEntry[] {
  if (!isOwnSessionDir(home, dirname(resolve(current)))) return [];
  const dir = trashDirOf(current);
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => name.endsWith(".jsonl"));
  } catch {
    return [];
  }
  const entries: SessionTrashEntry[] = [];
  for (const name of names.sort()) {
    const file = join(dir, name);
    const meta = readMeta(file);
    if (meta === null) continue;
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    entries.push({
      file,
      title: titleOf(file, text),
      trashedAt: meta.trashedAt,
      daysLeft: daysLeftOf(meta.trashedAt, now),
    });
  }
  return entries.sort((a, b) => Date.parse(b.trashedAt) - Date.parse(a.trashedAt));
}

export function restoreSession(home: string, file: string): TrashResult {
  const trashed = resolve(file);
  if (!isOwnSessionFile(home, trashed) || !inTrash(trashed)) return { ok: false, file: trashed };
  const meta = readMeta(trashed);
  if (meta === null) return { ok: false, file: trashed };
  const from = resolve(meta.from);
  if (inTrash(from) || !isOwnSessionDir(home, dirname(from))) return { ok: false, file: trashed };
  const restored = restoredPath(from);
  mkdirSync(dirname(restored), { recursive: true });
  renameSync(trashed, restored);
  rmSync(metaPathOf(trashed), { force: true });
  return { ok: true, file: restored };
}

export function purgeTrash(home: string, now: Date): number {
  let names: string[];
  try {
    names = readdirSync(join(resolve(home), "sessions"));
  } catch {
    return 0;
  }
  let purged = 0;
  for (const name of names) {
    const dir = join(resolve(home), "sessions", name);
    if (!isOwnSessionDir(home, dir)) continue;
    let files: string[];
    try {
      files = readdirSync(join(dir, TRASH_DIR)).filter((entry) => entry.endsWith(".jsonl"));
    } catch {
      continue;
    }
    for (const entry of files) {
      const file = join(dir, TRASH_DIR, entry);
      const meta = readMeta(file);
      if (meta === null || daysLeftOf(meta.trashedAt, now) > 0) continue;
      rmSync(file, { force: true });
      rmSync(metaPathOf(file), { force: true });
      purged += 1;
    }
  }
  return purged;
}

export function sessionTrashRun(home: string, request: SessionTrashRequest): DataResponse {
  switch (request.kind) {
    case "sessions.trash": {
      const result = trashSession(home, request.file);
      if (!result.ok) return { ok: false, code: "invalid-request", error: "这个会话文件不在可回收的位置。" };
      return { ok: true, data: { file: result.file } };
    }
    case "sessions.trashList":
      return { ok: true, data: listTrash(home, request.current) };
    case "sessions.restore": {
      const result = restoreSession(home, request.file);
      if (!result.ok) {
        return { ok: false, code: "invalid-request", error: "这个文件不在回收站里，或回收记录已丢失。" };
      }
      return { ok: true, data: { file: result.file } };
    }
  }
}
