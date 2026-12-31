import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasListItem, CanvasPatch } from "@shared/canvas-doc.js";
import type { CanvasType } from "@shared/canvas-types.js";
import { PLUGINS } from "@shared/plugins.js";
import * as client from "../client.js";
import { useVaultReload } from "../board/reload-registry.js";

export type CanvasesStatus = "loading" | "ready" | "error";

export type ChangeTypeResult =
  | { ok: true; undo: () => Promise<boolean> }
  | { ok: false; error: string };

export interface CanvasesResource {
  status: CanvasesStatus;
  items: CanvasListItem[];
  error: string | null;
  create(title?: string, subject?: string | null, type?: CanvasType): Promise<string | null>;
  trash(id: string): Promise<string | null>;
  restore(trashId: string): Promise<string | null>;
  rename(id: string, title: string): Promise<boolean>;
  changeType(id: string, type: CanvasType): Promise<ChangeTypeResult>;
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
    async (title = "", subject: string | null = null, type?: CanvasType): Promise<string | null> => {
      const request =
        type === undefined
          ? { kind: "canvas.create" as const, title, subject }
          : { kind: "canvas.create" as const, title, subject, type };
      const result = await client.data(request);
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

  const changeType = useCallback(
    async (id: string, type: CanvasType): Promise<ChangeTypeResult> => {
      const read = await client.data({ kind: "canvas.read", id });
      if (!read.ok) {
        fail(read.error);
        return { ok: false, error: read.error };
      }
      const storedType = read.data.xuegen.type;
      const storedPlugins = read.data.xuegen.plugins;
      const touched = PLUGINS.some((plugin) => Object.hasOwn(storedPlugins ?? {}, plugin.id));
      if (storedType === type && !touched) {
        setError(null);
        return { ok: true, undo: async (): Promise<boolean> => true };
      }
      const clearPlugins: Record<string, null> = {};
      for (const plugin of PLUGINS) clearPlugins[plugin.id] = null;
      const patch: CanvasPatch = { type, plugins: clearPlugins };
      const result = await client.data({ kind: "canvas.patch", id, patch });
      if (!result.ok) {
        fail(result.error);
        return { ok: false, error: result.error };
      }
      setError(null);
      reload();
      const restorePlugins: Record<string, boolean | null> = {};
      for (const plugin of PLUGINS) {
        const value = storedPlugins?.[plugin.id];
        restorePlugins[plugin.id] = typeof value === "boolean" ? value : null;
      }
      const undoPatch: CanvasPatch = { type: storedType ?? null, plugins: restorePlugins };
      return {
        ok: true,
        undo: async (): Promise<boolean> => {
          const undone = await client.data({ kind: "canvas.patch", id, patch: undoPatch });
          if (!undone.ok) {
            fail(undone.error);
            return false;
          }
          setError(null);
          reload();
          return true;
        },
      };
    },
    [fail, reload],
  );

  return { status, items, error, create, trash, restore, rename, changeType, reload };
}
