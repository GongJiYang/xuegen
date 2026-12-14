import { useCallback, useRef, useState } from "react";
import type { SessionTrashEntry } from "@shared/session-trash.js";
import * as client from "../client.js";
import { useBoardResource } from "../board/use-resource.js";

export interface TrashView {
  status: "loading" | "ready" | "error";
  entries: SessionTrashEntry[];
  error: string | null;
  restoring: string | null;
  errors: Record<string, string>;
  restore(file: string): Promise<boolean>;
  reload(): void;
}

export function useTrash(current: string | null): TrashView {
  const resource = useBoardResource(
    () =>
      current === null
        ? Promise.resolve({ ok: true as const, data: [] as SessionTrashEntry[] })
        : client.data({ kind: "sessions.trashList", current }),
    [current],
  );
  const [restoring, setRestoring] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const inFlight = useRef(false);
  const reload = resource.reload;

  const restore = useCallback(
    async (file: string): Promise<boolean> => {
      if (inFlight.current) return false;
      inFlight.current = true;
      setRestoring(file);
      setErrors((current) => {
        const next = { ...current };
        delete next[file];
        return next;
      });
      try {
        const result = await client.data({ kind: "sessions.restore", file });
        if (result.ok) {
          reload();
          return true;
        }
        setErrors((current) => ({ ...current, [file]: result.error }));
        return false;
      } finally {
        inFlight.current = false;
        setRestoring(null);
      }
    },
    [reload],
  );

  return {
    status: resource.state.status,
    entries: resource.state.status === "ready" ? resource.state.value : [],
    error: resource.state.status === "error" ? resource.state.message : null,
    restoring,
    errors,
    restore,
    reload,
  };
}
