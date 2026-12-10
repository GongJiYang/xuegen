/**
 * Calendar month view types (`calendar.mjs month --json`): the day cells the
 * board's month grid and the skins' calendar panels render.
 */

/** One day in the calendar month view. */
export interface CalendarDay {
  records: { course: string; heading: string }[];
  plans: { course: string; label: string }[];
  /** Due self-read blocks, plus unchecked `## 课后读` rows of course pages: those
   *  carry the `#讲后读-` mark in `slug`, `index` (row number on that course page)
   *  and, when the course links a book, `book`. */
  readingDue: { slug: string; title: string; book?: string; index?: number }[];
  log: string[];
  note: string | null;
}

/** A month of aggregated calendar content, keyed by `YYYY-MM-DD`. */
export interface CalendarMonth {
  month: string;
  days: Record<string, CalendarDay>;
}
