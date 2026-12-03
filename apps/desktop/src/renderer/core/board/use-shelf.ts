/**
 * Bookshelf view model.
 *
 * Exposes the books currently being read (`shelf.today`: one planned and one
 * free slot) plus the whole shelf (`shelf.list`). 「读完这段」 waits out its
 * undo window in `use-control-card` and only then calls `done`, which records
 * the block as read through `bookshelf.mjs done`; 「摘几句」 calls `extract`,
 * which appends one `#待做卡` line to the book page. Each write reloads the
 * resources that change.
 *
 * A write holds a synchronous lock on its key until the request settles, so a
 * second click while the first is still in flight sends nothing: the hook's
 * return value only updates after the await, which is exactly the window a
 * double click lands in.
 *
 * It also feeds the 书房 dialog's progress table (`overview`).
 */

import { useRef } from "react";
import type { ShelfListItem, ShelfToday } from "@shared/data-protocol.js";
import type { ShelfCards, ShelfMode } from "@shared/shelf-reading.js";
import type { ShelfDraft, ShelfDraftOptionKind, ShelfWeek } from "@shared/shelf-draft.js";
import * as client from "../client.js";
import { todayKey } from "../today.js";
import { useBoardResource, type BoardResource } from "./use-resource.js";
import { useShelfOverview, type ShelfOverviewResource } from "../shelf-overview/use-shelf-overview.js";

export interface ShelfResource {
  today: BoardResource<ShelfToday>;
  list: BoardResource<ShelfListItem[]>;
  /** The 书房 dialog's progress table: the picked book's `shelf.overview`. */
  overview: ShelfOverviewResource;
  /** 这周每天读多少页（`shelf.week`）。 */
  week: BoardResource<ShelfWeek>;
  /** 加书草稿（`shelf.drafts`）：学根写好、等用户在卡上选的书。 */
  drafts: BoardResource<ShelfDraft[]>;
  /** Record today's block of `slug` as read; reloads `today` and `list`. */
  done(slug: string): Promise<boolean>;
  /** 照某种排法把草稿搬进书房；成功重读整个书房，返回 null，失败返回错误文字。 */
  acceptDraft(slug: string, option: ShelfDraftOptionKind): Promise<string | null>;
  /** 丢掉草稿；成功重读 drafts，返回 null，失败返回错误文字。 */
  dropDraft(slug: string): Promise<string | null>;
  /** Save one extract line; reloads `list`. Resolves the failure message, or null on success. */
  extract(slug: string, page: number, text: string): Promise<string | null>;
  /** 改读法（自己读 / 代读 / 跟课读，`shelf.mode`）；成功后重读整个书房。 */
  setMode(slug: string, mode: ShelfMode): Promise<boolean>;
  /** 做卡开关（`shelf.cards`）；成功后重读 `list` 与 `today`。 */
  setCards(slug: string, cards: ShelfCards): Promise<boolean>;
  /** 回读某段的代读要点（`shelf.digestShow`，只读、不重载）。 */
  digestShow(slug: string, index: number): Promise<{ heading: string; text: string } | null>;
  /** 记「第 N 段要点已看」（`shelf.digestSeen`）；成功后重读 `today`。 */
  digestSeen(slug: string, index: number): Promise<boolean>;
  reload(): void;
}

export function useShelf(): ShelfResource {
  // Keys of the writes in flight (`done:<slug>`, `extract:<slug>:<page>:<text>`,
  // `mode:<slug>`, `cards:<slug>`, `seen:<slug>:<index>`).
  const inFlight = useRef<Set<string>>(new Set());
  const today = useBoardResource(() => client.data({ kind: "shelf.today", today: todayKey() }), []);
  const list = useBoardResource(() => client.data({ kind: "shelf.list" }), []);
  const overview = useShelfOverview(list.state);
  const week = useBoardResource(() => client.data({ kind: "shelf.week", today: todayKey() }), []);
  const drafts = useBoardResource(() => client.data({ kind: "shelf.drafts", today: todayKey() }), []);

  const reload = (): void => {
    today.reload();
    list.reload();
    overview.reload();
    week.reload();
    drafts.reload();
  };

  return {
    today,
    list,
    overview,
    week,
    drafts,
    reload,
    done: async (slug) => {
      const key = `done:${slug}`;
      // A click while this book's write is still in flight records nothing.
      if (inFlight.current.has(key)) return false;
      inFlight.current.add(key);
      try {
        const result = await client.data({ kind: "shelf.done", slug, today: todayKey() });
        if (result.ok) reload();
        return result.ok;
      } finally {
        inFlight.current.delete(key);
      }
    },
    acceptDraft: async (slug, option) => {
      const key = `draft:${slug}`;
      // A second click while this draft's write is still in flight sends nothing.
      if (inFlight.current.has(key)) return null;
      inFlight.current.add(key);
      try {
        const result = await client.data({ kind: "shelf.draftAccept", slug, option, today: todayKey() });
        if (result.ok) {
          reload();
          return null;
        }
        return result.error;
      } finally {
        inFlight.current.delete(key);
      }
    },
    dropDraft: async (slug) => {
      const key = `draft:${slug}`;
      // Dropping the same draft twice is one drop: the second sends nothing.
      if (inFlight.current.has(key)) return null;
      inFlight.current.add(key);
      try {
        const result = await client.data({ kind: "shelf.draftDrop", slug, today: todayKey() });
        if (result.ok) {
          drafts.reload();
          return null;
        }
        return result.error;
      } finally {
        inFlight.current.delete(key);
      }
    },
    extract: async (slug, page, text) => {
      const key = `extract:${slug}:${page}:${text}`;
      // The same line saved twice is one line: drop the second save silently.
      if (inFlight.current.has(key)) return null;
      inFlight.current.add(key);
      try {
        const result = await client.data({ kind: "shelf.extract", slug, page, text, today: todayKey() });
        if (result.ok) {
          list.reload();
          return null;
        }
        return result.error;
      } finally {
        inFlight.current.delete(key);
      }
    },
    setMode: async (slug, mode) => {
      const key = `mode:${slug}`;
      // A click while this book's write is still in flight sends nothing.
      if (inFlight.current.has(key)) return false;
      inFlight.current.add(key);
      try {
        const result = await client.data({ kind: "shelf.mode", slug, mode, today: todayKey() });
        if (result.ok) reload();
        return result.ok;
      } finally {
        inFlight.current.delete(key);
      }
    },
    setCards: async (slug, cards) => {
      const key = `cards:${slug}`;
      if (inFlight.current.has(key)) return false;
      inFlight.current.add(key);
      try {
        const result = await client.data({ kind: "shelf.cards", slug, cards });
        if (result.ok) {
          list.reload();
          today.reload();
        }
        return result.ok;
      } finally {
        inFlight.current.delete(key);
      }
    },
    digestShow: async (slug, index) => {
      const result = await client.data({ kind: "shelf.digestShow", slug, index });
      return result.ok ? { heading: result.data.heading, text: result.data.text } : null;
    },
    digestSeen: async (slug, index) => {
      const key = `seen:${slug}:${index}`;
      if (inFlight.current.has(key)) return false;
      inFlight.current.add(key);
      try {
        const result = await client.data({ kind: "shelf.digestSeen", slug, index, today: todayKey() });
        if (result.ok) today.reload();
        return result.ok;
      } finally {
        inFlight.current.delete(key);
      }
    },
  };
}
