/** 读书重设计（reading-redesign-1203.html）的书房文案。core/strings.ts 已到上限，所以单放。 */
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const WEEKDAY_NAMES = ["一", "二", "三", "四", "五", "六", "日"] as const;

function readDays(raw: string | null): number[] {
  if (raw === null) return [];
  const indexes = raw
    .split(",")
    .map((token) => WEEKDAYS.indexOf(token.trim() as (typeof WEEKDAYS)[number]))
    .filter((index) => index >= 0);
  return [...new Set(indexes)].sort((left, right) => left - right);
}

export const shelfReadingStrings = {
  modes: { self: "自己读", proxy: "代读", course: "跟课读" } as const,
  /** 代读书第一行的进度：「要点 2 / 12 段」。 */
  digestProgress: (done: number, total: number): string => `要点 ${done} / ${total} 段`,
  /** meta 末尾：「做卡 开」/「做卡 关」。 */
  cardsState: (on: boolean): string => `做卡 ${on ? "开" : "关"}`,
  /** 开关按钮文字＝点了以后的状态：现在关 →「做卡：开」。 */
  cardsToggle: (on: boolean): string => `做卡：${on ? "关" : "开"}`,
  /** days 原串 → 「周一、五、六」；null → 自己读「每天」、代读「每天一段」。 */
  days: (raw: string | null, proxy: boolean): string => {
    const indexes = readDays(raw);
    if (indexes.length === 0 || indexes.length === WEEKDAYS.length) {
      return proxy ? "每天一段" : "每天";
    }
    const names = indexes.map((index) => WEEKDAY_NAMES[index]);
    return `周${names[0]}${names.slice(1).map((name) => `、${name}`).join("")}`;
  },
  courseHeading: "主课教材（跟课读）",
  courseUnread: (n: number): string => (n === 0 ? "课后读都读完了" : `课后读 ${n} 条没读`),
};
