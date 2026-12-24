import { useCallback, useEffect, useRef, useState } from "react";
import type {
  KeysOverview,
  ProbeResult,
  SourceDraft,
} from "@shared/model-sources.js";
import { data } from "../client.js";

export interface KeySourcesState {
  overview: KeysOverview | null;
  error: string | null;
  testingId: string | null;
  migrated: number | null;
  reload(): void;
  testRow(id: string): Promise<void>;
  save(draft: SourceDraft, test?: ProbeResult): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  migrate(): Promise<void>;
  setTavily(apiKey: string | null): Promise<boolean>;
  setExa(apiKey: string | null): Promise<boolean>;
}

export function useKeySources(): KeySourcesState {
  const [overview, setOverview] = useState<KeysOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [migrated, setMigrated] = useState<number | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(() => {
    void (async () => {
      const result = await data({ kind: "keys.overview" });
      if (!alive.current) return;
      if (result.ok) {
        setOverview(result.data);
        setError(null);
      } else {
        setError(result.error);
      }
    })();
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const testRow = useCallback(
    async (id: string) => {
      const row = overview?.sources.find((item) => item.id === id);
      if (row === undefined) return;
      setTestingId(id);
      const result = await data({
        kind: "keys.test",
        id,
        source: { kind: row.kind, baseUrl: row.baseUrl },
      });
      if (!alive.current) return;
      setTestingId(null);
      if (result.ok) reload();
      else setError(result.error);
    },
    [overview, reload],
  );

  const save = useCallback(async (draft: SourceDraft, test?: ProbeResult) => {
    const result = await data({
      kind: "keys.save",
      draft,
      ...(test !== undefined ? { test } : {}),
    });
    if (!alive.current) return false;
    if (result.ok) {
      setOverview(result.data);
      setError(null);
      return true;
    }
    setError(result.error);
    return false;
  }, []);

  const remove = useCallback(async (id: string) => {
    const result = await data({ kind: "keys.remove", id });
    if (!alive.current) return false;
    if (result.ok) {
      setOverview(result.data);
      setError(null);
      return true;
    }
    setError(result.error);
    return false;
  }, []);

  const migrate = useCallback(async () => {
    const result = await data({ kind: "keys.migrate" });
    if (!alive.current) return;
    if (result.ok) {
      setOverview(result.data.overview);
      setMigrated(result.data.moved.length);
      setError(null);
    } else {
      setError(result.error);
    }
  }, []);

  const setTavily = useCallback(async (apiKey: string | null) => {
    const result = await data({ kind: "keys.tavily", apiKey });
    if (!alive.current) return false;
    if (result.ok) {
      setOverview(result.data);
      setError(null);
      return true;
    }
    setError(result.error);
    return false;
  }, []);

  const setExa = useCallback(async (apiKey: string | null) => {
    const result = await data({ kind: "keys.exa", apiKey });
    if (!alive.current) return false;
    if (result.ok) {
      setOverview(result.data);
      setError(null);
      return true;
    }
    setError(result.error);
    return false;
  }, []);

  return {
    overview,
    error,
    testingId,
    migrated,
    reload,
    testRow,
    save,
    remove,
    migrate,
    setTavily,
    setExa,
  };
}
