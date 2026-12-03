/** 书房列表样例（batch-shelf-2c + 读书重设计 1203）：总控 / 阅读 panel 共用。 */

import type { ShelfListItem } from "@shared/data-protocol.js";
import type { PaperList } from "@shared/shelf-reading.js";

/** 书房 list 样例（batch-shelf-2c）：Epp 在读 + CTM 排队，日期对齐 2026-11-11。 */
export const SAMPLE_SHELF_LIST: ShelfListItem[] = [
  {
    slug: "epp",
    title: "Discrete Mathematics and Its Applications",
    short: "Epp",
    slot: "planned", mode: "self", cards: "off", digests: [],
    order: 1,
    status: "reading",
    total: 81,
    position: 1,
    started: "2026-11-10",
    end: "2027-01-28",
    target: null,
    targetLate: null,
    extracts: [
      { index: 1, page: 14, text: "A universal statement says that a certain property is true for all elements of a set.", carded: "2026-11-09" },
      { index: 2, page: 16, text: "An existential statement says that there is at least one thing for which the property is true.", carded: null },
      { index: 3, page: 17, text: "The most common way to prove a universal statement is by generalizing from the generic particular.", carded: null },
    ],
    coreRead: [
      { pages: "12–15", course: "discrete-math-epp", label: "§1.3 变量与量化", date: "2026-11-09" },
      { pages: "3–5", course: "discrete-math-epp", label: "§1.1 命题形式", date: "2026-11-06" },
    ],
    afterReads: [
      { index: 1, label: "§1.1–1.4", pages: "1–5、7–12", course: "discrete-math-epp", date: "2026-11-11", done: false, readOn: null },
    ],
    upcoming: [
      { index: 2, date: "2026-11-11", title: "Ch1 §1.1–1.4", from: 10, to: 18 },
      { index: 3, date: "2026-11-12", title: "Ch1 §1.5–1.8", from: 19, to: 27 },
      { index: 4, date: "2026-11-13", title: "Ch2 §2.1–2.2", from: 28, to: 36 },
      { index: 5, date: "2026-11-14", title: "Ch2 §2.3–2.4", from: 37, to: 45 },
      { index: 6, date: "2026-11-15", title: "Ch2 §2.5", from: 46, to: 52 },
    ],
  },
  {
    slug: "ctm",
    title: "Concepts, Techniques, and Models of Computer Programming",
    short: "CTM",
    slot: "planned", mode: "self", cards: "off", digests: [],
    order: 2,
    status: "queued",
    total: 79,
    position: 0,
    started: "",
    end: "2027-01-28",
    target: null,
    targetLate: null,
    extracts: [],
    coreRead: [],
    afterReads: [],
    upcoming: [
      { index: 1, date: "2026-11-11", title: "Ch1 §1.1–1.5", from: 1, to: 9 },
      { index: 2, date: "2026-11-12", title: "Ch1 §1.6–1.10", from: 10, to: 18 },
      { index: 3, date: "2026-11-13", title: "Ch1 §1.11–1.15", from: 19, to: 27 },
      { index: 4, date: "2026-11-14", title: "Ch1 §1.16–1.18", from: 28, to: 34 },
      { index: 5, date: "2026-11-15", title: "Ch2 §2.1", from: 35, to: 43 },
    ],
  },
];

/** 书房「代读」样例行（读书重设计 ①）：供给总控面板示例。 */
export const SAMPLE_SHELF_PROXY: ShelfListItem = {
  slug: "thinking-in-systems",
  title: "Thinking in Systems: A Primer",
  short: "Systems",
  slot: "free", mode: "proxy", cards: "on", digests: [1, 2],
  order: 3,
  status: "reading",
  total: 12,
  position: 2,
  started: "2026-12-01",
  end: "2026-12-13",
  target: null,
  targetLate: null,
  extracts: [],
  coreRead: [],
  afterReads: [],
  upcoming: [],
};

/** 总控「书房」书栏样例：在读的自读 / 排队 / 代读各一本。 */
export const SAMPLE_CONTROL_SHELF_LIST: ShelfListItem[] = [...SAMPLE_SHELF_LIST, SAMPLE_SHELF_PROXY];

/** 主课教材（跟课读）样例：两门课各有没读的课后读。 */
export const SAMPLE_SHELF_COURSE = [
  { slug: "discrete-math-epp", short: "Epp", title: "Discrete Mathematics and Its Applications", unread: 2, meta: "课后读 2 条没读" },
  { slug: "ctm", short: "CTM", title: "Concepts, Techniques, and Models of Computer Programming", unread: 1, meta: "课后读 1 条没读" },
];

/** 论文栏样例（reading-redesign-1203 ①）：两篇待读、一篇读完。 */
export const SAMPLE_PAPERS: PaperList = {
  inbox: [
    {
      slug: "attention-is-all-you-need",
      title: "Attention Is All You Need",
      authors: "Vaswani et al.",
      year: "2017",
      url: "https://arxiv.org/abs/1706.03762",
      file: "raw/papers/attention-is-all-you-need.pdf",
      pages: 15,
      priority: "high",
      cards: "off",
      mode: "",
      added: "2026-12-03",
      read: "",
    },
    {
      slug: "out-of-the-tar-pit",
      title: "Out of the Tar Pit",
      authors: "Moseley, Marks",
      year: "2006",
      url: "",
      file: "raw/papers/out-of-the-tar-pit.pdf",
      pages: 66,
      priority: "medium",
      cards: "off",
      mode: "",
      added: "2026-12-02",
      read: "",
    },
  ],
  done: [
    {
      slug: "why-functional-programming-matters",
      title: "Why Functional Programming Matters",
      authors: "Hughes",
      year: "1990",
      url: "",
      file: "raw/papers/why-functional-programming-matters.pdf",
      pages: 26,
      priority: "medium",
      cards: "off",
      mode: "proxy",
      added: "2026-11-24",
      read: "2026-12-01",
    },
  ],
};
