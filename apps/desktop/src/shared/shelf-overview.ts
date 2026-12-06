/** One main-course lesson that covers (part of) a book section. */
export interface ShelfOverviewLesson {
  course: string;        // course slug
  id: string;            // "D4"
  date: string;          // projected date: where the lesson lands if the course opened today (shiftSchedule)
  plannedDate: string;   // the date on the course page
  done: boolean;         // listed in the course's 「完成：」 lines
  skim: boolean;         // the material names this section only inside 「（… 略读）」
}

/** One `## 课后读` row of the book page, attached to the section holding its first page. */
export interface ShelfOverviewAfterRead {
  index: number;         // 1-based, as in `## 课后读`
  label: string;
  pages: string;         // canonical page list, e.g. "1–5、7–12"
  ranges: { from: number; to: number }[];
  course: string;
  date: string;
  done: boolean;
  readOn: string | null;
}

/** One `## 分段` line. */
export interface ShelfOverviewSection {
  index: number;         // 1-based line number in `## 分段`
  title: string;         // "Ch1 §1.1–1.4"
  from: number;
  to: number;
  lessons: ShelfOverviewLesson[];        // sorted by date, then id
  afterReads: ShelfOverviewAfterRead[];  // sorted by index
  blocks: {
    total: number;       // 自读 blocks inside this section
    read: number;
    first: string | null;  // date of the section's first block (read: record date; unread: scheduled date); null when undated
    last: string | null;
    today: { index: number; from: number; to: number } | null; // the unread block scheduled for today
  };
}

/** One `## 目录` section row (`  - §3.1 … · pp.108–121`). */
export interface ShelfTocSection {
  label: string;
  title: string;
  from: number;
  to: number;
}

/** One `## 目录` chapter row, with the sections nested under it. */
export interface ShelfTocChapter {
  label: string;
  title: string;
  from: number;
  to: number;
  sections: ShelfTocSection[];
}

/** A `## 不读` item. `to` is null for 「pp.829 起」. */
export interface ShelfOverviewSkip {
  title: string;         // "Ch9 §9.8–9.9"
  from: number;
  to: number | null;
  dest: string;          // "C6 概率论" (the parenthesised text without a leading 「后续周期」)
}

/** `shelf-overview.mjs overview <vault> <slug> --json`. */
export interface ShelfOverview {
  slug: string;
  title: string;
  short: string;
  slot: "planned" | "free" | "guided";
  status: "queued" | "reading" | "paused" | "done";
  today: string;
  axis: { from: number; to: number };             // first section's from … last section's to
  chapters: { label: string; page: number }[];    // "Ch3" → first page of its first section, in order
  nowPage: number | null;                         // first page of the first unread block; null when all read
  target: string | null;
  targetPage: number | null;                      // `to` of the last block dated ≤ target; axis.from when none is; null without target
  coreRead: { from: number; to: number }[];       // pages already read as 课后读 (ticked rows + `## 讲后读已读`), merged ascending
  sections: ShelfOverviewSection[];
  skips: ShelfOverviewSkip[];
  /** `## 目录` chapters; empty without that section. */
  toc: ShelfTocChapter[];
}
