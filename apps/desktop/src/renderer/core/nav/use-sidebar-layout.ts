import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { insertNew, seedLayout, type SidebarLayout } from "@shared/sidebar-layout.js";
import * as client from "../client.js";
import { useVaultReload } from "../board/reload-registry.js";
import { buildCanvasList } from "./canvas-list.js";
import type { Folder } from "./folders.js";
import { navStrings } from "./strings.js";

export interface UseSidebarLayoutInput {
  canvases: readonly CanvasListItem[];
  folders: Folder[];
  canvasesReady: boolean;
  subjectsReady: boolean;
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
  const { canvases, folders, canvasesReady, subjectsReady, onNotice } = input;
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
        layoutRef.current = result.data.layout;
        setLayout(result.data.layout);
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
    if (!loaded || !canvasesReady || !subjectsReady) return;
    if (readFailedRef.current || writeBlockedRef.current || writingRef.current) return;
    const current = layoutRef.current;
    const currentEntries = entriesRef.current;
    if (current === null) {
      const next = seedLayout(currentEntries);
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
    const next = insertNew(current, currentEntries);
    if (next === current) return;
    writingRef.current = true;
    void client
      .data({ kind: "sidebar.update", op: "insert", layout: next })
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
  }, [loaded, canvasesReady, subjectsReady, signature, layout]);
  return { layout, bad, error };
}
