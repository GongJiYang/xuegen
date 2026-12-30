import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { CourseRecordStatus } from "@shared/course-end.js";
import * as client from "../client.js";
import type { FinishPhase } from "./finish-core.js";

export type FoldRecordState = "idle" | "loading" | "error" | "missing" | "ready";

export interface FoldRecordResult {
  state: FoldRecordState;
  recordStatus: CourseRecordStatus | null;
  retry: () => void;
}

type CacheEntry =
  | { kind: "loading" }
  | { kind: "ready"; data: CourseRecordStatus }
  | { kind: "error" };

const cache = new Map<string, CacheEntry>();
const lastGood = new Map<string, CourseRecordStatus>();
const tokens = new Map<string, number>();
const listeners = new Set<() => void>();
let tokenSeq = 0;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit(): void {
  for (const listener of [...listeners]) listener();
}

function keyOf(slug: string, record: string | null): string | null {
  if (record === null || record === "" || slug === "") return null;
  return `${slug}\u0000${record}`;
}

function viewOf(data: CourseRecordStatus): { state: FoldRecordState; recordStatus: CourseRecordStatus } {
  return data.exists
    ? { state: "ready", recordStatus: data }
    : { state: "missing", recordStatus: data };
}

function readFoldRecord(key: string, slug: string, record: string): void {
  if (cache.has(key)) return;
  tokenSeq += 1;
  const token = tokenSeq;
  tokens.set(key, token);
  cache.set(key, { kind: "loading" });
  emit();
  void client.data({ kind: "course.recordStatus", slug, record }).then(
    (result) => {
      if (tokens.get(key) !== token) return;
      tokens.delete(key);
      if (result.ok) {
        lastGood.set(key, result.data);
        cache.set(key, { kind: "ready", data: result.data });
      } else {
        cache.set(key, { kind: "error" });
      }
      emit();
    },
    () => {
      if (tokens.get(key) !== token) return;
      tokens.delete(key);
      cache.set(key, { kind: "error" });
      emit();
    },
  );
}

export function dropFoldRecord(key: string): void {
  tokens.delete(key);
  if (!cache.delete(key)) return;
  emit();
}

export function invalidateFoldRecords(): void {
  tokens.clear();
  cache.clear();
  emit();
}

export function resetFoldRecords(): void {
  tokens.clear();
  cache.clear();
  lastGood.clear();
  emit();
}

export function useFoldRecord({
  slug,
  record,
  phase,
  visible,
}: {
  slug: string;
  record: string | null;
  phase: FinishPhase;
  visible: boolean;
}): FoldRecordResult {
  const key = keyOf(slug, record);
  const entry = useSyncExternalStore(
    subscribe,
    () => (key === null ? null : (cache.get(key) ?? null)),
    () => (key === null ? null : (cache.get(key) ?? null)),
  );
  const previousPhase = useRef(phase);
  useEffect(() => {
    if (phase === "written" && previousPhase.current !== "written" && key !== null) {
      dropFoldRecord(key);
    }
    previousPhase.current = phase;
  }, [phase, key]);
  useEffect(() => {
    if (!visible || key === null || record === null || slug === "" || entry !== null) return;
    readFoldRecord(key, slug, record);
  }, [visible, key, slug, record, entry]);
  const retry = useCallback((): void => {
    if (key === null) return;
    dropFoldRecord(key);
  }, [key]);
  if (key === null) return { state: "idle", recordStatus: null, retry };
  if (entry !== null) {
    if (entry.kind === "ready") return { ...viewOf(entry.data), retry };
    if (entry.kind === "error") return { state: "error", recordStatus: null, retry };
  }
  const previous = lastGood.get(key);
  if (previous !== undefined) return { ...viewOf(previous), retry };
  if (entry !== null && entry.kind === "loading") return { state: "loading", recordStatus: null, retry };
  return { state: "idle", recordStatus: null, retry };
}
