import type { RouteShow } from "@shared/route-draft.js";
import { data } from "../client.js";
import { todayKey } from "../today.js";

export const FILL_SLUG = "current-route";

type Material = RouteShow["materials"][number];
type FilledMaterial = Material & { title: string };

export type EnsureFillResult = { ok: true } | { ok: false; error: string };

function failed(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function filledMaterials(show: RouteShow): FilledMaterial[] {
  return show.materials.filter((item): item is FilledMaterial => item.title !== null);
}

function openSubjects(show: RouteShow): Set<string> {
  const kept = new Set(show.kept);
  const subjects = new Set<string>();
  for (const row of show.rows) {
    if (row.recovery || kept.has(row.id)) continue;
    for (const subject of [...row.main, ...row.aux]) subjects.add(subject);
  }
  return subjects;
}

export async function ensureFillDraft(): Promise<EnsureFillResult> {
  const drafts = await data({ kind: "route.drafts" });
  if (!drafts.ok) return failed(drafts.error);

  if (!drafts.data.some((entry) => entry.slug === FILL_SLUG)) {
    const made = await data({ kind: "route.fromRoute", slug: FILL_SLUG });
    return made.ok ? { ok: true } : failed(made.error);
  }

  const current = await data({ kind: "route.show", slug: FILL_SLUG, today: todayKey() });
  if (!current.ok) return failed(current.error);
  const diff = current.data.diff;
  if (diff.changed.length === 0 && diff.added.length === 0 && diff.removed.length === 0) return { ok: true };

  const old = filledMaterials(current.data);

  const dropped = await data({ kind: "route.drop", slug: FILL_SLUG });
  if (!dropped.ok) return failed(dropped.error);

  const made = await data({ kind: "route.fromRoute", slug: FILL_SLUG });
  if (!made.ok) return failed(made.error);

  const rebuilt = await data({ kind: "route.show", slug: FILL_SLUG, today: todayKey() });
  if (!rebuilt.ok) return failed(rebuilt.error);

  const open = openSubjects(rebuilt.data);
  const existing = new Set(rebuilt.data.materials.map((item) => item.subject));

  for (const material of old) {
    if (!open.has(material.subject) || existing.has(material.subject)) continue;
    const written = await data({
      kind: "route.setMaterial",
      slug: FILL_SLUG,
      material: {
        subject: material.subject,
        title: material.title,
        shelf: material.shelf,
        ref: material.ref,
        practice: material.practice,
        lessons: null,
      },
    });
    if (!written.ok) return failed(written.error);
    existing.add(material.subject);
  }

  return { ok: true };
}
