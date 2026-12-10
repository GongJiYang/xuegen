/**
 * The reading side of the 总控 今日卡: 课后读 titles and rows, and the 书房
 * rows.
 *
 * Pure, like `control-card.ts` itself: every title, book and date is an
 * argument, and `control-card.ts` re-exports the names callers already import.
 */

import type { ShelfBook, ShelfToday } from "@shared/data-protocol.js";
import { strings } from "../strings.js";
import { shelfReadingStrings } from "../shelf-reading/strings.js";
import type { ControlCardRow } from "./control-card.js";

/**
 * A calendar readingDue item's course slug, the 课后读 label it shows, and the
 * course-page row 「读完了」 writes back to — or null when the item is not a
 * 课后读 row (its slug carries `#讲后读-`) or lacks the `index` field the write
 * needs. `course` is the slug before the `#`: the course page that holds the
 * row. `book` is the linked book page when the item names one, else null — a
 * course with no book still has 课后读, it just cannot 陪读.
 *
 * The title reads 「课后读 · <标签> · <课程标题>」 (old data still says 「讲后读 · …」), so the label
 * is the middle segment.
 */
export function afterReadEntry(item: {
  slug: string;
  title: string;
  book?: string;
  index?: number;
}): { slug: string; label: string; course: string; index: number; book: string | null } | null {
  const hash = item.slug.indexOf("#讲后读-");
  if (hash === -1 || item.index === undefined) return null;
  const body = item.title.startsWith("课后读 · ")
    ? item.title.slice("课后读 · ".length)
    : item.title.startsWith("讲后读 · ")
      ? item.title.slice("讲后读 · ".length)
      : item.title;
  const cut = body.lastIndexOf(" · ");
  const course = item.slug.slice(0, hash);
  return {
    slug: course,
    label: (cut === -1 ? body : body.slice(0, cut)).trim(),
    course,
    index: item.index,
    book: item.book ?? null,
  };
}

/**
 * One unchecked 课后读 of an earlier month, in the same item shape as a
 * `calendar.mjs` `readingDue` entry, so `afterReadEntry` parses it and the row
 * builder needs no second code path. Unchecked readings before this month are
 * gone from the calendar month; `shelf.list` still holds them on the book page.
 */
export function bookAfterReadItem(
  book: { slug: string },
  after: { index: number; label: string; course: string },
  courseName: string,
): { slug: string; title: string; book: string; index: number } {
  return {
    slug: `${after.course}#讲后读-${book.slug}-${after.index}`,
    title: `课后读 · ${after.label} · ${courseName}`,
    book: book.slug,
    index: after.index,
  };
}

/** A 课后读 calendar title as shown to the learner: 「课后读 · …」. */
export function afterReadTitle(title: string): string {
  if (title.startsWith("课后读 · ")) return title;
  if (title.startsWith("讲后读 · "))
    return `${strings.control.card.afterReadPrefix}${title.slice("讲后读 · ".length)}`;
  if (title.startsWith("讲后读 "))
    return `${strings.control.card.afterReadPrefix}${title.slice("讲后读 ".length)}`;
  return title;
}

/** The sub line of an unread 自读 block: 第 n / N 段, plus the 课后读 overlap note. */
function selfSub(book: ShelfBook): string {
  const card = strings.control.card;
  const parts = [card.shelfDay(book.position + 1, book.total)];
  if (book.coreOverlap !== null) parts.push(card.shelfCore(book.coreOverlap));
  return parts.join(" · ");
}

/** The sub line of an unread 导读 segment: 第 n / N 节, plus the minute limit when set. */
function guidedSub(book: ShelfBook): string {
  return strings.control.card.guidedSub(book.position + 1, book.total, book.limit);
}

/**
 * One bookshelf row. `prefix` names the slot (自读 · / 自读（计划外）· / 导读 ·),
 * `unreadSub` writes the sub line of a block still to read.
 *
 * A block already recorded today shows ✓ with the 摘几句 button; a book resumed
 * today shows the block without the button (it is tomorrow's); a block still
 * to read shows 「读完这段」 plus `unreadSub`; a finished book produces no row.
 */
function bookRow(prefix: string, book: ShelfBook, unreadSub: (book: ShelfBook) => string): ControlCardRow | null {
  const card = strings.control.card;
  const accompany = (chunk: { title: string; from: number; to: number }) => ({
    label: card.accompany,
    action: {
      kind: "accompany" as const,
      prompt: card.accompanyBookPrompt(book.title, book.slug, chunk),
      book: { slug: book.slug, short: book.short },
    },
  });
  if (book.doneToday && book.doneChunk !== null) {
    return {
      group: "read",
      side: null,
      mark: "done",
      text: prefix + card.shelfChunk(book.short, book.doneChunk),
      sub: book.chunk !== null ? card.shelfDoneSub(book.chunk) : card.shelfFinished,
      button: card.extract,
      action: {
        kind: "extract",
        slug: book.slug,
        pages: `pp.${book.doneChunk.from}–${book.doneChunk.to}`,
      },
      hint: card.extractHint,
    };
  }
  if (book.chunk === null) return null;
  // 今天刚恢复：这一段明天才读，不给「读完这段」按钮。
  if (book.resumedToday) {
    return {
      group: "read",
      mark: "plan",
      text: prefix + card.shelfChunk(book.short, book.chunk),
      sub: card.shelfResumed,
      button: null,
      action: null,
      hint: null,
    };
  }
  // Neutral facts only (panel v2): no 「晚了 N 天」 — the 书房 block shows the dates.
  return {
    group: "read",
    side: accompany(book.chunk),
    mark: "plan",
    text: prefix + card.shelfChunk(book.short, book.chunk),
    sub: unreadSub(book),
    button: card.shelfDone,
    action: { kind: "shelfDone", slug: book.slug },
    hint: card.shelfDoneHint,
  };
}

/**
 * The 书房 rows: the planned and the free book.
 *
 * An empty 计划外 slot gets no row: whether to add another book is the learner's
 * decision, so the card does not nag about it.
 */
export function shelfRows(shelf: ShelfToday): ControlCardRow[] {
  const card = strings.control.card;
  const rows: ControlCardRow[] = [];
  // 代读书只走 `proxyRows`（写 / 看要点），不出「读完这段」。
  if (shelf.planned !== null && shelf.planned.mode !== "proxy") {
    const row = bookRow(card.shelfPlanned, shelf.planned, selfSub);
    if (row !== null) rows.push(row);
  }
  if (shelf.free !== null && shelf.free.mode !== "proxy") {
    const row = bookRow(card.shelfFree, shelf.free, selfSub);
    if (row !== null) rows.push(row);
  }
  return rows;
}

/**
 * The 代读 rows: every in-reading proxy book, one row each. A block still to
 * write today asks 「写今天的要点」; a written one opens 「看要点」 and shows
 * done once seen. A finished proxy book produces no row.
 *
 * 按星期读 (guided) proxy books are included: they read like any other proxy
 * book, and a 读完这段 row would be rejected by `bookshelf.mjs done`.
 */
export function proxyRows(shelf: ShelfToday): ControlCardRow[] {
  const card = shelfReadingStrings;
  const rows: ControlCardRow[] = [];
  const books = [...(shelf.self ?? []), ...shelf.guided.filter((book) => book.mode === "proxy")];
  const seen = new Set<string>();
  for (const book of books) {
    if (book.mode !== "proxy") continue;
    if (seen.has(book.slug)) continue;
    seen.add(book.slug);
    if (book.doneToday && book.doneChunk !== null) {
      rows.push({
        group: "read",
        mark: book.digestSeenToday ? "done" : "plan",
        text: card.digestRow(book.short, book.doneChunk.index),
        sub: card.digestSubDone(book.doneChunk),
        button: card.digestView,
        action: { kind: "digestView", slug: book.slug, short: book.short, index: book.doneChunk.index },
        hint: null,
      });
    } else if (!book.doneToday && book.chunk !== null) {
      rows.push({
        group: "read",
        mark: "plan",
        text: card.digestRow(book.short, book.chunk.index),
        sub: card.digestSubTodo(book.chunk),
        button: card.digestWrite,
        action: { kind: "digestWrite", slug: book.slug, short: book.short },
        hint: null,
      });
    }
  }
  return rows;
}

/**
 * The 导读 rows: the guided books due today, one row each. They sit in the
 * 阅读 group before 课后读 and mark done through the same `shelfDone` path.
 * A proxy book among them is skipped: it only gets its digest rows from
 * `proxyRows`, since `bookshelf.mjs done` refuses a 读完一段 on a proxy book.
 */
export function guidedRows(shelf: ShelfToday): ControlCardRow[] {
  const card = strings.control.card;
  const rows: ControlCardRow[] = [];
  for (const book of shelf.guided) {
    if (book.mode === "proxy") continue;
    const row = bookRow(card.guidedPrefix, book, guidedSub);
    if (row !== null) rows.push(row);
  }
  return rows;
}
