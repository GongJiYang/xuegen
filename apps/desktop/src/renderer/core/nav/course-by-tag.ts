import type { SessionsView } from "../../skins/contract.js";

export function coursesByTag(groups: SessionsView["groups"]): (tag: string) => string | null {
  const known = new Map<string, Set<string>>();
  for (const group of groups) {
    for (const row of group.rows) {
      if (row.kind !== "course" || row.slug === null || row.tag === "") continue;
      known.set(row.tag, (known.get(row.tag) ?? new Set<string>()).add(row.slug));
    }
  }
  return (tag) => {
    const slugs = known.get(tag);
    return slugs?.size === 1 ? ([...slugs][0] ?? null) : null;
  };
}
