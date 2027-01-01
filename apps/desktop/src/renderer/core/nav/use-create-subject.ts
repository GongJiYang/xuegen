import { createContext, useCallback, useEffect, useRef, useState } from "react";
import * as client from "../client.js";

export interface CreateSubjectApi {
  create(title: string): Promise<boolean>;
  createIn?(title: string, onOpened?: (id: string) => void): Promise<{ id: string; title: string } | null>;
  busy: boolean;
  error: string | null;
  clearError(): void;
}

export const CreateSubjectContext = createContext<CreateSubjectApi | null>(null);

export function plainReason(message: string): string {
  return message
    .replace(/^脚本 [^\n]*?执行失败：/, "")
    .replace(/^subjects:\s*/, "")
    .trim();
}

export function useCreateSubject(options: { open: (id: string, title: string) => void }): CreateSubjectApi {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const openRef = useRef(options.open);
  useEffect(() => {
    openRef.current = options.open;
  }, [options.open]);
  const clearError = useCallback((): void => {
    setError(null);
  }, []);
  const createIn = useCallback(
    async (title: string, onOpened?: (id: string) => void): Promise<{ id: string; title: string } | null> => {
      if (busyRef.current) return null;
      busyRef.current = true;
      setBusy(true);
      setError(null);
      try {
        const result = await client.data({ kind: "subject.create", title });
        if (!result.ok) {
          setError(plainReason(result.error));
          return null;
        }
        openRef.current(result.data.id, result.data.title);
        onOpened?.(result.data.id);
        return { id: result.data.id, title: result.data.title };
      } catch (reason) {
        setError(plainReason(reason instanceof Error ? reason.message : String(reason)));
        return null;
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [],
  );
  const create = useCallback(async (title: string): Promise<boolean> => (await createIn(title)) !== null, [createIn]);
  return { create, createIn, busy, error, clearError };
}
