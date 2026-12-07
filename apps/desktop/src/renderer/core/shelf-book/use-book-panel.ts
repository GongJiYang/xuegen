/**
 * The book panel's data (shelf-1206 ②): the outline of the open book and one
 * digest on demand. `ask` only parks the question in the composer draft; it
 * never sends by itself.
 */

import { useCallback, useState } from "react";
import type { BookOutline } from "@shared/shelf-reading.js";
import * as client from "../client.js";
import { useBoardResource } from "../board/use-resource.js";
import { todayKey } from "../today.js";
import { bookPanelView, type BookPanelView } from "./book-view.js";

export interface BookPanel {
  view: BookPanelView | null | "loading" | "failed";
  digest(index: number): Promise<string | null>;
  draft: string | null;
  ask(text: string): void;
  takeDraft(): void;
}

const NO_OUTLINE: BookOutline | null = null;

export function useBookPanel(current: { slug: string; short: string } | null): BookPanel {
  const slug = current?.slug ?? null;
  const resource = useBoardResource(
    () =>
      slug === null
        ? Promise.resolve({ ok: true as const, data: NO_OUTLINE })
        : client.data({ kind: "shelf.outline", slug, today: todayKey() }),
    [slug],
  );
  const [draft, setDraft] = useState<string | null>(null);

  const view: BookPanel["view"] =
    current === null
      ? null
      : resource.state.status === "loading"
        ? "loading"
        : resource.state.status === "error"
          ? "failed"
          : resource.state.value === null
            ? null
            : bookPanelView(resource.state.value);

  const digest = useCallback(
    async (index: number): Promise<string | null> => {
      if (slug === null) return null;
      const result = await client.data({ kind: "shelf.digestShow", slug, index });
      return result.ok ? result.data.text : null;
    },
    [slug],
  );

  const ask = useCallback((text: string): void => setDraft(text), []);
  const takeDraft = useCallback((): void => setDraft(null), []);

  return { view, digest, draft, ask, takeDraft };
}
