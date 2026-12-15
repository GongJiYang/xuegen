/**
 * 「改动记录」的状态（history-1118.html）：打开时读 `history.list`，可再要 90 天；
 * 撤销一条时锁住整张表（一次只撤一行），成功后刷新别处、再读一遍列表。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HistoryEntry } from "@shared/history.js";
import * as client from "../client.js";
import { useVaultReload } from "../board/reload-registry.js";
import { historyStrings } from "./strings.js";
import {
  historyDays,
  manualRows,
  undoConfirm,
  type HistoryContext,
  type HistoryProps,
  type HistoryRow,
} from "./view.js";

export function useHistory(ctx: HistoryContext, reload: () => void): HistoryProps {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(30);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [undone, setUndone] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(0);
  const daysView = useMemo(() => historyDays(entries, ctx), [entries, ctx]);
  const manual = useMemo(() => manualRows(entries, ctx), [entries, ctx]);
  const inFlight = useRef(false);

  useVaultReload(() => setVersion((current) => current + 1));

  useEffect(() => {
    if (!open) return;
    const run = { cancelled: false };
    void Promise.resolve().then(() => {
      if (!run.cancelled) setStatus("loading");
    });
    void client.data({ kind: "history.list", days }).then((result) => {
      if (run.cancelled) return;
      if (result.ok) {
        setEntries(result.data);
        setLoadError(null);
        setStatus("ready");
      } else {
        setLoadError(historyStrings.loadFailed(result.error));
        setStatus("error");
      }
    });
    return () => {
      run.cancelled = true;
    };
  }, [open, days, version]);

  const onMore = useCallback(() => {
    setDays((current) => (current < 90 ? 90 : current));
  }, []);

  const onUndo = useCallback(
    (row: HistoryRow) => {
      const id = row.ids[0];
      if (inFlight.current || id === undefined) return;
      inFlight.current = true;
      setPending(id);
      setErrors((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      void client
        .data({ kind: "history.undo", ids: row.ids })
        .then((result) => {
          if (result.ok) {
            reload();
            setUndone((current) => [...current, id]);
            setVersion((current) => current + 1);
          } else {
            setErrors((current) => ({ ...current, [id]: historyStrings.failed(result.error) }));
          }
        })
        .finally(() => {
          inFlight.current = false;
          setPending(null);
        });
    },
    [reload],
  );

  return {
    open,
    onOpenChange: setOpen,
    status,
    loadError,
    days: daysView,
    manual,
    long: days >= 90,
    canMore: days < 90,
    onMore,
    pending,
    undone,
    errors,
    confirmFor: (row) => undoConfirm(row, entries, ctx),
    onUndo,
  };
}
