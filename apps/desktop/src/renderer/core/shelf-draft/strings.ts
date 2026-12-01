/** 加书草稿卡（shelf-pacing-1130.html ③ ④）。core/strings.ts 已到上限，所以单放。 */
export const shelfDraftStrings = {
  headingFits: (title: string): string => `《${title}》这样读`,
  headingChoose: (title: string): string => `《${title}》放不下，选一种`,
  weekdays: { mon: "周一", tue: "周二", wed: "周三", thu: "周四", fri: "周五", sat: "周六", sun: "周日" } as const,
  daysText: (names: string[]): string => (names.length === 0 ? "每天读一段" : `${names.join("、")}各读一段`),
  summaryFits: (pages: number, segments: number, min: number, max: number, days: string, start: string, end: string): string =>
    `全书 ${pages} 页，切成 ${segments} 段，每段 ${min === max ? min : `${min}–${max}`} 页。${days}，${start} 开始，预计 ${end} 读完。`,
  summaryChoose: (segments: number, min: number, max: number, maxDaily: number, cap: number): string =>
    `每段 ${min === max ? min : `${min}–${max}`} 页，共 ${segments} 段。照每天读的话每天最多 ${maxDaily} 页，超过 ${cap} 页。`,
  why: (reason: string): string => `为什么：${reason}`,
  pages: (from: number, to: number): string => `${from}–${to}`,
  day: (mmdd: string, weekday: string): string => `${mmdd} ${weekday}`,
  /** 分段表「哪天」格：`12-04 五`（表头已写「哪天」，周字省掉）。 */
  rowDay: (mmdd: string, weekday: string): string => `${mmdd} ${weekday.replace("周", "")}`,
  more: (n: number, last: string): string => `… 另外 ${n} 段，到 ${last}`,
  load: (maxDaily: number, cap: number): string => `加上以后每天合计最多 ${maxDaily} 页（上限 ${cap} 页）`,
  note: "读完的段在今日卡上勾；想有人陪着读，点那一段的「陪读 →」。",
  problem: (index: number, title: string, pages: number, cap: number): string => `第 ${index} 段 ${title} ${pages} 页，超过 ${cap} 页`,
  choice: {
    "as-is": "照这样排",
    "light-days": "只排在读得少的日子",
    queue: "排队，等前一本读完再开始",
    "ignore-cap": "照每天读，先不管上限",
  } as const,
  span: (start: string, end: string): string => `${start} 开始，预计 ${end} 读完`,
  maxDaily: (n: number): string => `每天合计最多 ${n} 页`,
  shifted: (short: string, to: string): string => `${short} 往后挪到 ${to}`,
  overDays: (n: number, cap: number): string => `${n} 天超过 ${cap} 页`,
  accept: "照这样排",
  acceptChosen: "照选的排",
  edit: "改一改…",
  drop: "不加了",
  editHint: "在下面告诉学根怎么改，比如「一周读 3 天」「段切大一点」。",
  failed: (message: string): string => `没排成：${message}`,
  /** 加一本书的小框（设计稿 ②）：只填三样。 */
  form: {
    title: "加一本书",
    book: "书",
    bookPlaceholder: "书名，或 PDF 路径",
    mode: "读法",
    modes: { self: "自读", guide: "导读" } as const,
    modeHint: "自读：每天一段；导读：只在导读日读一节",
    target: "目标日期",
    targetPlaceholder: "可不填，例如 2027-01-15",
    send: "让学根排一下",
    cancel: "取消",
  },
  /** 分段表的表头（设计稿 ③）。 */
  table: { index: "段", title: "章节", pages: "页", day: "哪天" },
  /** 改读法小选单（设计稿 ⑤）。 */
  mode: {
    title: "怎么读这本",
    options: {
      self: { title: "自读", hint: "每天一段，学根按目录切" },
      guide: { title: "导读", hint: "只在导读日读一节，概览和术语" },
      pace: { title: "换个节奏", hint: "告诉学根一周几天、一段多大，重新排" },
    },
    ok: "好",
    cancel: "取消",
  },
};
