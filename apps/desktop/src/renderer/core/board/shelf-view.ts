/**
 * The 书房 section of the reading panel.
 *
 * Source: `shelf.list` (`bookshelf.mjs list --json` → `ShelfListItem[]`), the
 * same book rows the CLI prints. Pure functions only — `today` is injected so
 * this module never reads the clock, matching the board's other view models;
 * the skins only render what comes out of {@link shelfPanel}.
 */

import type { ShelfListItem, ShelfUpcoming } from "@shared/data-protocol.js";
import { strings } from "../strings.js";
import { shelfReadingStrings } from "../shelf-reading/strings.js";
import { compareText } from "../../../shared/text-order.js";

/** Mixed into `ReadingPanelProps`: 代读行的「看要点」(close the dialog, open the digest in the 总控 reader). */
export interface ShelfDigestProps {
  onViewDigest?: ((slug: string, short: string, index: number) => void) | undefined;
}
export type { ShelfWeekProps } from "../shelf-week/panel.js";
export type { ShelfDraftsProps } from "../shelf-draft/panel.js";

export interface ShelfBookView {
  slug: string;
  title: string;
  short: string;
  position: number;
  total: number;
  /** 0–1 for the progress bar. */
  progress: number;
  end: string;
  /** 「今天：Ch1 §1.1–1.4 · pp.10–18」 or 「下一段 11-10：…」, null when finished. */
  next: string | null;
  /** The rest of `upcoming` as 「11-11 · Ch1 … · pp.19–27」. */
  later: string[];
  /** The schedule line under the bar: 段 for a self-read book, 节 for a 导读书. */
  meta: string;
  coreRead: { pages: string; label: string; date: string }[];
  extracts: { page: number; text: string; carded: string | null }[];
  /** How many extracts are still 「#待做卡」. */
  pending: number;
}

export interface ShelfQueued {
  slug: string;
  title: string;
  total: number;
  after: string | null;
  end: string;
}

export interface ShelfProxyView {
  slug: string;
  title: string;
  short: string;
  /** 「要点 1 / 26 段 · 下一段 12-05：Ch1 不需要感（上） · pp.29–45」；写完了只有前半句。 */
  meta: string;
  /** 最近写过要点的段号，没写过为 null（「看要点 →」只在非 null 时出）。 */
  lastDigest: number | null;
}

export interface ShelfPanelView {
  planned: ShelfBookView | null;
  /** The 导读书 (slot `guided`) still on the board, by slug. */
  guided: ShelfBookView[];
  queue: ShelfQueued[];
  free: ShelfBookView | null;
  /** 代读的书（mode proxy，在读或暂停），按 slug 排；没有时为空数组。 */
  proxy?: ShelfProxyView[];
}

// Same UTC day math as `skills/reading/bookshelf.mjs`'s `addDays`.
function addDays(date: string, n: number): string {
  const time = Date.parse(`${date}T00:00:00Z`);
  return new Date(time + n * 86400000).toISOString().slice(0, 10);
}

function chunkText(row: ShelfUpcoming): string {
  return `${row.title} · pp.${row.from}–${row.to}`;
}

function bookView(item: ShelfListItem, today: string): ShelfBookView {
  const first = item.upcoming[0];
  const extracts = item.extracts.map(({ page, text, carded }) => ({ page, text, carded }));
  return {
    slug: item.slug,
    title: item.title,
    short: item.short,
    position: item.position,
    total: item.total,
    progress: item.total > 0 ? item.position / item.total : 0,
    end: item.end,
    next:
      first === undefined
        ? null
        : first.date === today
          ? strings.reading.shelfToday(chunkText(first))
          : item.slot === "guided"
            ? strings.reading.shelfNextGuidedOn(first.date.slice(5), chunkText(first))
            : strings.reading.shelfNextOn(first.date.slice(5), chunkText(first)),
    later: item.upcoming
      .slice(1)
      .map((row) => `${row.date.slice(5)} · ${row.title} · pp.${row.from}–${row.to}`),
    meta:
      item.slot === "guided"
        ? strings.reading.shelfGuidedMeta(item.position, item.total, item.end)
        : strings.reading.shelfMeta(item.position, item.total, item.end),
    coreRead: item.coreRead
      .map(({ pages, label, date }) => ({ pages, label, date }))
      .sort((a, b) => compareText(b.date, a.date)),
    extracts,
    pending: extracts.filter((extract) => extract.carded === null).length,
  };
}

export function shelfPanel(list: ShelfListItem[], today: string): ShelfPanelView {
  // 跟课读、代读的书不进「在读 / 排队 / 也在读 / 按星期读」四块（shelf-dialog-1204 ④）。
  const own = list.filter((item) => item.mode !== "course" && item.mode !== "proxy");
  const plannedItem = own.find((item) => item.slot === "planned" && item.status === "reading") ?? null;
  const freeItem = own.find((item) => item.slot === "free" && item.status === "reading") ?? null;
  const planned = plannedItem === null ? null : bookView(plannedItem, today);

  // Queue order follows `order` (null last); each book starts the day after the
  // previous one's projected end, or after the in-progress book's — today when
  // nothing is being read.
  const queue: ShelfQueued[] = [];
  let start = planned === null ? today : addDays(planned.end, 1);
  let after = planned?.short ?? null;
  const queued = own
    .filter((item) => item.slot === "planned" && item.status === "queued")
    .sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER));
  for (const item of queued) {
    const end = addDays(start, item.total - 1);
    queue.push({ slug: item.slug, title: item.title, total: item.total, after, end });
    after = item.short;
    start = addDays(end, 1);
  }

  const proxy = list
    .filter((item) => item.mode === "proxy" && (item.status === "reading" || item.status === "paused"))
    .sort((a, b) => compareText(a.slug, b.slug))
    .map((item) => {
      const view = bookView(item, today);
      const head = shelfReadingStrings.digestProgress(item.digests.length, item.total);
      return {
        slug: item.slug,
        title: item.title,
        short: item.short,
        meta: view.next === null ? head : `${head} · ${view.next}`,
        lastDigest: item.digests.length > 0 ? Math.max(...item.digests) : null,
      };
    });

  return {
    planned,
    guided: own
      .filter((item) => item.slot === "guided" && (item.status === "reading" || item.status === "paused"))
      .sort((left, right) => compareText(left.slug, right.slug))
      .map((item) => bookView(item, today)),
    queue,
    free: freeItem === null ? null : bookView(freeItem, today),
    proxy,
  };
}
