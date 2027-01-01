import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { insertNew, layoutItemKeys, seedLayout, type SidebarLayout } from "@shared/sidebar-layout.js";
import * as client from "../client.js";
import { useVaultReload } from "../board/reload-registry.js";
import { buildCanvasList } from "./canvas-list.js";
import type { Folder } from "./folders.js";
import { navStrings } from "./strings.js";

export interface UseSidebarLayoutInput {
  canvases: readonly CanvasListItem[];
  folders: Folder[];
  subjectsReady: boolean;
  ready: boolean;
  assignedCourses?: readonly string[];
  onNotice?: (message: string) => void;
}

export interface SidebarLayoutState {
  layout: SidebarLayout | null;
  bad: boolean;
  error: string | null;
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
        if (!(writeBlockedRef.current && result.data.layout === null && layoutRef.current !== null)) {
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
      void client
        .data({ kind: "sidebar.update", op: "seed", layout: next })
        .then((result) => {
          writingRef.current = false;
          if (!result.ok) {
            writeBlockedRef.current = true;
            setError(result.error);
            return;
          }
          layoutRef.current = result.data.layout;
          setLayout(result.data.layout);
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
    void client
      .data(request)
      .then((result) => {
        writingRef.current = false;
        if (!result.ok) {
          writeBlockedRef.current = true;
          setError(result.error);
          return;
        }
        layoutRef.current = result.data.layout;
        setLayout(result.data.layout);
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
  return { layout, bad, error };
}
