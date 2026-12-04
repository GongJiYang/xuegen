/**
 * Loads the whole-book progress (`shelf.overview`) of the book picked in the
 * 书房 dialog. The book list comes from `shelf.list`, so the switcher and the
 * shelf block always show the same books; until the reader picks one, the
 * first tab is shown. No book → no request, and the state is `null`.
 */
import { useState } from "react";
import type { ShelfListItem } from "@shared/data-protocol.js";
import type { ShelfOverview } from "@shared/shelf-overview.js";
import * as client from "../client.js";
import { todayKey } from "../today.js";
import type { AsyncState } from "../board/state.js";
import { useBoardResource } from "../board/use-resource.js";
import { bookTabs, pickBook, type BookTab } from "./view.js";

export interface ShelfOverviewResource {
  tabs: BookTab[];
  selected: string | null;
  select(slug: string): void;
  state: AsyncState<ShelfOverview | null>;
  /** The picked book's `shelf.list` row (its 读法), or null until the list is ready. */
  item: ShelfListItem | null;
  reload(): void;
}

export function useShelfOverview(list: AsyncState<ShelfListItem[]>): ShelfOverviewResource {
  const [picked, setPicked] = useState<string | null>(null);
  const tabs = list.status === "ready" ? bookTabs(list.value) : [];
  const selected = pickBook(tabs, picked);
  const item = list.status === "ready" ? (list.value.find((book) => book.slug === selected) ?? null) : null;
  const today = todayKey();
  const resource = useBoardResource<ShelfOverview | null>(
    () =>
      selected === null
        ? Promise.resolve({ ok: true as const, data: null })
        : client.data({ kind: "shelf.overview", slug: selected, today }),
    [selected, today],
  );
  return { tabs, selected, select: setPicked, state: resource.state, item, reload: resource.reload };
}
