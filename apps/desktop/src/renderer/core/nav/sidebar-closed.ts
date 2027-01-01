import { useCallback, useState } from "react";

export const CLOSED_AREAS_KEY = "xuegen.sidebar.areas.closed";
export const LOOSE_AREA_ID = "no";

export function readClosedAreas(): string[] {
  try {
    const raw = window.localStorage.getItem(CLOSED_AREAS_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

export function writeClosedAreas(ids: readonly string[]): void {
  try {
    window.localStorage.setItem(CLOSED_AREAS_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    return;
  }
}

export interface ClosedAreasApi {
  closed: ReadonlySet<string>;
  isClosed(id: string): boolean;
  toggle(id: string): void;
  open(id: string): void;
  forget(id: string): void;
}

export function useClosedAreas(): ClosedAreasApi {
  const [ids, setIds] = useState<string[]>(readClosedAreas);
  const persist = useCallback((next: string[]): void => {
    setIds(next);
    writeClosedAreas(next);
  }, []);
  const toggle = useCallback(
    (id: string): void => {
      persist(ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]);
    },
    [ids, persist],
  );
  const open = useCallback(
    (id: string): void => {
      if (!ids.includes(id)) return;
      persist(ids.filter((item) => item !== id));
    },
    [ids, persist],
  );
  const forget = useCallback(
    (id: string): void => {
      if (!ids.includes(id)) return;
      persist(ids.filter((item) => item !== id));
    },
    [ids, persist],
  );
  const closed = new Set(ids);
  return { closed, isClosed: (id) => closed.has(id), toggle, open, forget };
}
