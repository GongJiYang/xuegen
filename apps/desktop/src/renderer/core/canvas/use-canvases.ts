import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import * as client from "../client.js";
import { useVaultReload } from "../board/reload-registry.js";

export type CanvasesStatus = "loading" | "ready" | "error";

export interface CanvasesResource {
  status: CanvasesStatus;
  items: CanvasListItem[];
  error: string | null;
  create(title?: string, subject?: string | null): Promise<string | null>;
  trash(id: string): Promise<string | null>;
  restore(trashId: string): Promise<string | null>;
  rename(id: string, title: string): Promise<boolean>;
  reload(): void;
}

function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useCanvases(): CanvasesResource {
  const [status, setStatus] = useState<CanvasesStatus>("loading");
  const [items, setItems] = useState<CanvasListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const runIdRef = useRef(0);

  const begin = useCallback(() => {
    const runId = (runIdRef.current += 1);
    void client
      .data({ kind: "canvas.list" })
      .then((result) => {
        if (runId !== runIdRef.current) return;
        if (result.ok) {
          setItems(result.data);
          setStatus("ready");
          setError(null);
          return;
        }
        setStatus("error");
        setError(result.error);
      })
      .catch((reason: unknown) => {
        if (runId !== runIdRef.current) return;
        setStatus("error");
        setError(reasonOf(reason));
      });
  }, []);

  const reload = useCallback(() => {
    setStatus((current) => (current === "ready" ? current : "loading"));
    begin();
  }, [begin]);

  useEffect(() => {
    begin();
    return () => {
      runIdRef.current += 1;
    };
  }, [begin]);

  useVaultReload(reload, "canvas");

  const fail = useCallback((message: string): void => {
    setError(message);
  }, []);

  const create = useCallback(
    async (title = "", subject: string | null = null): Promise<string | null> => {
      const result = await client.data({ kind: "canvas.create", title, subject });
      if (!result.ok) {
        fail(result.error);
        return null;
      }
      setError(null);
      reload();
      return result.data.id;
    },
    [fail, reload],
  );

  const trash = useCallback(
    async (id: string): Promise<string | null> => {
      const result = await client.data({ kind: "canvas.trash", id });
      if (!result.ok) {
        fail(result.error);
        return null;
      }
      setError(null);
      reload();
      return result.data.id;
    },
    [fail, reload],
  );

  const restore = useCallback(
    async (trashId: string): Promise<string | null> => {
      const result = await client.data({ kind: "canvas.restore", id: trashId });
      if (!result.ok) {
        fail(result.error);
        return null;
      }
      setError(null);
      reload();
      return result.data.id;
    },
    [fail, reload],
  );

  const rename = useCallback(
    async (id: string, title: string): Promise<boolean> => {
      const result = await client.data({ kind: "canvas.patch", id, patch: { title } });
      if (!result.ok) {
        fail(result.error);
        return false;
      }
      setError(null);
      reload();
      return true;
    },
    [fail, reload],
  );

  return { status, items, error, create, trash, restore, rename, reload };
}
