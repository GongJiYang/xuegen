import { useRef, useState } from "react";
import type { RouteDraftEntry } from "@shared/route-draft.js";
import { compareText } from "@shared/text-order.js";
import { data } from "../client.js";
import { useBoardResource } from "../board/use-resource.js";
import { FILL_SLUG } from "./fill-draft.js";
import { routeImportStrings as s } from "./strings.js";

export interface RouteDraftsBanner {
  slug: string;
  kind: "import" | "fill";
  line: string;
  open: string;
  drop: string;
}

export interface RouteDraftsState {
  banner: RouteDraftsBanner | null;
  busy: boolean;
  error: string | null;
  reload: () => void;
  onDrop: (slug: string) => void;
}

type GoodEntry = Extract<RouteDraftEntry, { title: string }>;

function shortDate(updated: string): string {
  return updated.slice(5);
}

function newer(a: GoodEntry, b: GoodEntry): GoodEntry {
  if (a.updated !== b.updated) return a.updated > b.updated ? a : b;
  return compareText(a.slug, b.slug) > 0 ? a : b;
}

function bannerOf(entries: RouteDraftEntry[]): RouteDraftsBanner | null {
  const good = entries.filter((entry): entry is GoodEntry => !("error" in entry));
  const imports = good.filter((entry) => entry.slug !== FILL_SLUG);
  if (imports.length > 0) {
    const pick = imports.reduce(newer);
    return {
      slug: pick.slug,
      kind: "import",
      line: s.bannerImport(pick.title, shortDate(pick.updated)),
      open: s.bannerOpen,
      drop: s.bannerDrop,
    };
  }
  const fill = good.find((entry) => entry.slug === FILL_SLUG);
  if (fill === undefined) return null;
  return {
    slug: fill.slug,
    kind: "fill",
    line: s.bannerFill(fill.filled, fill.subjects),
    open: s.bannerContinue,
    drop: s.bannerDrop,
  };
}

export function useRouteDrafts(): RouteDraftsState {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef<Set<string>>(new Set());
  const resource = useBoardResource(() => data({ kind: "route.drafts" }), []);
  const banner = resource.state.status === "ready" ? bannerOf(resource.state.value) : null;

  const onDrop = (slug: string): void => {
    if (inFlight.current.has(slug)) return;
    inFlight.current.add(slug);
    setBusy(true);
    void (async () => {
      try {
        const result = await data({ kind: "route.drop", slug });
        if (!result.ok) {
          setError(s.failed(result.error));
          return;
        }
        setError(null);
        resource.reload();
      } finally {
        inFlight.current.delete(slug);
        setBusy(false);
      }
    })();
  };

  return { banner, busy, error, reload: resource.reload, onDrop };
}
