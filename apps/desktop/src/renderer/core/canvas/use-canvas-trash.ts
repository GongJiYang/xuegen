import { useCallback, useRef, useState } from "react";
import type { CanvasTrashEntry } from "@shared/canvas-doc.js";
import * as client from "../client.js";
import { useBoardResource } from "../board/use-resource.js";

export interface CanvasTrashView {
  status: "loading" | "ready" | "error";
  entries: CanvasTrashEntry[];
  error: string | null;
  restoring: string | null;
  errors: Record<string, string>;
  restore(id: string): Promise<string | null>;
  reload(): void;
}

export function useCanvasTrash(): CanvasTrashView {
  const resource = useBoardResource(
    () => client.data({ kind: "canvas.trashList" }),
    [],
    "canvas",
  );
  const [restoring, setRestoring] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const inFlight = useRef(false);
  const reload = resource.reload;

  const restore = useCallback(
    async (id: string): Promise<string | null> => {
      if (inFlight.current) return null;
      inFlight.current = true;
      setRestoring(id);
      setErrors((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      try {
        const result = await client.data({ kind: "canvas.restore", id });
        if (result.ok) {
          reload();
          return result.data.id;
        }
        setErrors((current) => ({ ...current, [id]: result.error }));
        return null;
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
