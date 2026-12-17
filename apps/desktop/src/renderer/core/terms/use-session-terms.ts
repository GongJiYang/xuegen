/**
 * Loads the glossaries of the subjects a session touches. Each subject is
 * fetched once and kept in a module-level cache, so switching back to a subject
 * never re-requests it; a failed subject is skipped rather than failing the
 * whole answer. The caller decides how to index them (one index per subject in
 * the 总控, one merged index elsewhere).
 */

import { useEffect, useState } from "react";
import type { DomainGlossary } from "@shared/data-protocol.js";
import * as client from "../client.js";
import { useVaultReload } from "../board/reload-registry.js";

const cached = new Map<string, DomainGlossary>();

/** Load one subject, reusing the cache when it already has the glossary. */
async function loadOne(subjectId: string): Promise<DomainGlossary | null> {
  const hit = cached.get(subjectId);
  if (hit !== undefined) return hit;
  const result = await client.data({ kind: "domain.glossary", subject: subjectId });
  if (!result.ok) return null;
  cached.set(subjectId, result.data);
  return result.data;
}

/** Load every subject, dropping the ones that fail. */
async function loadAll(subjectIds: readonly string[]): Promise<DomainGlossary[]> {
  const loaded = await Promise.all(subjectIds.map((subjectId) => loadOne(subjectId)));
  return loaded.filter((glossary): glossary is DomainGlossary => glossary !== null);
}

/** The session's subject glossaries; null while empty or loading. */
export function useSessionGlossaries(subjectIds: readonly string[]): DomainGlossary[] | null {
  const idsKey = subjectIds.join(",");
  const [loaded, setLoaded] = useState<{ key: string; glossaries: DomainGlossary[] | null }>({
    key: "",
    glossaries: null,
  });
  const [version, setVersion] = useState(0);

  useVaultReload(() => {
    for (const id of idsKey === "" ? [] : idsKey.split(",")) cached.delete(id);
    setVersion((current) => current + 1);
  });

  useEffect(() => {
    const ids = idsKey === "" ? [] : idsKey.split(",");
    if (ids.length === 0) return;
    let cancelled = false;
    void loadAll(ids).then((glossaries) => {
      if (cancelled) return;
      setLoaded({ key: idsKey, glossaries });
    });
    return () => {
      cancelled = true;
    };
  }, [idsKey, version]);

  return idsKey !== "" && loaded.key === idsKey ? loaded.glossaries : null;
}
