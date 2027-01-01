import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import {
  applySidebarLayoutOp,
  emptySidebarLayout,
  insertNew,
  layoutItemKeys,
  sameSidebarLayout,
  seedLayout,
  type SidebarLayout,
  type SidebarLayoutOp,
} from "@shared/sidebar-layout.js";
import * as client from "../client.js";
import { useVaultReload } from "../board/reload-registry.js";
import { buildCanvasList } from "./canvas-list.js";
import type { Folder } from "./folders.js";
import { useLegacyFoldersImport } from "./use-legacy-folders-import.js";
import { navStrings } from "./strings.js";

export interface UseSidebarLayoutInput {
  canvases: readonly CanvasListItem[];
  folders: Folder[];
  subjectsReady: boolean;
  ready: boolean;
  assignedCourses?: readonly string[];
  onNotice?: (message: string) => void;
}

export type SidebarUndoOutcome = { ok: true } | { ok: false; error: string };

export type SidebarUpdateOutcome =
  | { ok: true; undo: () => Promise<SidebarUndoOutcome> }
  | { ok: false; error: string };

export interface SidebarLayoutState {
  layout: SidebarLayout | null;
  loaded: boolean;
  bad: boolean;
  error: string | null;
  update(op: SidebarLayoutOp): Promise<SidebarUpdateOutcome>;
}

interface PendingOp {
  id: number;
  op: SidebarLayoutOp;
  before: SidebarLayout;
}

interface QueueRef {
  current: Promise<void>;
}

function enqueue<T>(queue: QueueRef, task: () => Promise<T>): Promise<T> {
  const run = queue.current.then(task, task);
  queue.current = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useSidebarLayout(input: UseSidebarLayoutInput): SidebarLayoutState {
  const { canvases, folders, subjectsReady, ready, assignedCourses = [], onNotice } = input;
  const [layout, setLayout] = useState<SidebarLayout | null>(null);
  const [bad, setBad] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const layoutRef = useRef<SidebarLayout | null>(null);
  const readRunRef = useRef(0);
  const readFailedRef = useRef(false);
  const writeBlockedRef = useRef(false);
  const writingRef = useRef(false);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingRef = useRef<PendingOp[]>([]);
  const seqRef = useRef(0);
  const noticeRef = useRef(onNotice);
  useEffect(() => {
    noticeRef.current = onNotice;
  }, [onNotice]);
  const entries = useMemo(
    () => buildCanvasList({ canvases, folders, subjectsReady, layout: null }),
    [canvases, folders, subjectsReady],
  );
  const entriesRef = useRef(entries);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);
  const signature = useMemo(
    () => entries.map((entry) => `${entry.key}\u0001${entry.subjectId ?? ""}`).join("\u0002"),
    [entries],
  );
  const assignedKey = assignedCourses.join("\u0001");
  const assigned = useMemo(
    () => new Set(assignedKey === "" ? [] : assignedKey.split("\u0001")),
    [assignedKey],
  );
  const load = useCallback(() => {
    const run = readRunRef.current + 1;
    readRunRef.current = run;
    void client
      .data({ kind: "sidebar.read" })
      .then((result) => {
        if (run !== readRunRef.current) return;
        if (!result.ok) {
          readFailedRef.current = true;
          setError(result.error);
          setLoaded(true);
          return;
        }
        readFailedRef.current = false;
        setError(null);
        setBad(result.data.bad);
        if (
          pendingRef.current.length === 0 &&
          !(writeBlockedRef.current && result.data.layout === null && layoutRef.current !== null)
        ) {
          layoutRef.current = result.data.layout;
          setLayout(result.data.layout);
        }
        setLoaded(true);
      })
      .catch((reason: unknown) => {
        if (run !== readRunRef.current) return;
        readFailedRef.current = true;
        setError(reasonOf(reason));
        setLoaded(true);
      });
  }, []);
  useEffect(() => {
    load();
    return () => {
      readRunRef.current += 1;
    };
  }, [load]);
  useVaultReload(load, "canvas");
  useEffect(() => {
    if (!loaded || !ready) return;
    const currentEntries = entriesRef.current;
    if (readFailedRef.current) {
      if (layoutRef.current === null) {
        const fixed = seedLayout(currentEntries, assigned);
        layoutRef.current = fixed;
        setLayout(fixed);
      }
      return;
    }
    if (writeBlockedRef.current || writingRef.current) return;
    const current = layoutRef.current;
    if (current === null) {
      const next = seedLayout(currentEntries, assigned);
      layoutRef.current = next;
      setLayout(next);
      writingRef.current = true;
      void enqueue(queueRef, () =>
        client.data({ kind: "sidebar.update", op: "seed", layout: next }),
      )
        .then((result) => {
          writingRef.current = false;
          if (!result.ok) {
            writeBlockedRef.current = true;
            setError(result.error);
            return;
          }
          if (pendingRef.current.length === 0) {
            layoutRef.current = result.data.layout;
            setLayout(result.data.layout);
          }
          setBad(result.data.bad);
          if (result.data.bad) noticeRef.current?.(navStrings.sidebarLayoutBad);
        })
        .catch((reason: unknown) => {
          writingRef.current = false;
          writeBlockedRef.current = true;
          setError(reasonOf(reason));
        });
      return;
    }
    const next = insertNew(current, currentEntries, assigned);
    if (next === current) return;
    const nextKeys = new Set(layoutItemKeys(next));
    const remove = layoutItemKeys(current).filter((key) => !nextKeys.has(key));
    const request = {
      kind: "sidebar.update" as const,
      op: "insert" as const,
      layout: next,
      ...(remove.length === 0 ? {} : { remove }),
    };
    layoutRef.current = next;
    setLayout(next);
    writingRef.current = true;
    void enqueue(queueRef, () => client.data(request))
      .then((result) => {
        writingRef.current = false;
        if (!result.ok) {
          writeBlockedRef.current = true;
          setError(result.error);
          return;
        }
        if (pendingRef.current.length === 0) {
          layoutRef.current = result.data.layout;
          setLayout(result.data.layout);
        }
        if (result.data.bad) {
          setBad(true);
          noticeRef.current?.(navStrings.sidebarLayoutBad);
        }
      })
      .catch((reason: unknown) => {
        writingRef.current = false;
        writeBlockedRef.current = true;
        setError(reasonOf(reason));
      });
  }, [loaded, ready, signature, assigned, layout]);
  const runChangeRef = useRef<(op: SidebarLayoutOp) => Promise<SidebarUpdateOutcome>>(() =>
    Promise.resolve({ ok: false, error: "侧栏还没准备好" }),
  );
  const resyncRef = useRef<Promise<void> | null>(null);
  const resyncFromFile = useCallback((): Promise<void> => {
    if (resyncRef.current !== null) return resyncRef.current;
    const run = (async () => {
      try {
        for (;;) {
          while (pendingRef.current.length > 0) {
            const wait = queueRef.current;
            await wait.catch(() => undefined);
            await Promise.resolve();
            await Promise.resolve();
          }
          const result = await client.data({ kind: "sidebar.read" });
          if (!result.ok) return;
          if (pendingRef.current.length > 0) continue;
          readFailedRef.current = false;
          setBad(result.data.bad);
          layoutRef.current = result.data.layout;
          setLayout(result.data.layout);
          return;
        }
      } finally {
        resyncRef.current = null;
      }
    })();
    resyncRef.current = run;
    return run;
  }, []);
  const runChange = useCallback((op: SidebarLayoutOp): Promise<SidebarUpdateOutcome> => {
    const before = layoutRef.current ?? emptySidebarLayout();
    const optimistic = applySidebarLayoutOp(before, op);
    const entry: PendingOp = { id: (seqRef.current += 1), op, before };
    pendingRef.current = [...pendingRef.current, entry];
    if (!sameSidebarLayout(optimistic, before)) {
      layoutRef.current = optimistic;
      setLayout(optimistic);
    }
    const restore = async (reason: string): Promise<SidebarUpdateOutcome> => {
      setError(reason);
      await resyncFromFile();
      return { ok: false, error: reason };
    };
    const request = { kind: "sidebar.update" as const, ...op };
    return enqueue(queueRef, () => client.data(request))
      .then((result) => {
        pendingRef.current = pendingRef.current.filter((item) => item.id !== entry.id);
        if (!result.ok) return restore(result.error);
        const written = result.data.layout;
        const later = pendingRef.current.filter((item) => item.id > entry.id);
        if (later.length === 0 && !writingRef.current) {
          layoutRef.current = written;
          setLayout(written);
        }
        setBad(result.data.bad);
        if (result.data.bad) noticeRef.current?.(navStrings.sidebarLayoutBad);
        setError(null);
        const previous = result.data.previous === undefined ? entry.before : result.data.previous;
        let undone = false;
        const undo = async (): Promise<SidebarUndoOutcome> => {
          if (undone) return { ok: true };
          const outcome = await runChangeRef.current({
            op: "replace",
            expect: written,
            next: previous ?? emptySidebarLayout(),
          });
          if (!outcome.ok) return outcome;
          undone = true;
          return { ok: true };
        };
        const success: SidebarUpdateOutcome = { ok: true, undo };
        return success;
      })
      .catch((reason: unknown) => {
        pendingRef.current = pendingRef.current.filter((item) => item.id !== entry.id);
        return restore(reasonOf(reason));
      });
  }, [resyncFromFile]);
  useEffect(() => {
    runChangeRef.current = runChange;
  }, [runChange]);
  useLegacyFoldersImport({ enabled: loaded && ready, layout, readFailed: readFailedRef, runChange });
  const update = useCallback((op: SidebarLayoutOp) => runChange(op), [runChange]);
  return { layout, loaded, bad, error, update };
}
