/** 书房「这周每天读多少页」（shelf-pacing-1130.html ①）。core/strings.ts 已到上限，所以单放。 */
export const shelfWeekStrings = {
  cap: (cap: number): string => `每天 ${cap} 页`,
  other: "其他",
  pages: (n: number): string => `${n} 页`,
  dayHead: (date: string, weekday: string): string => `${date.slice(5)} 周${weekday}`,
  nothing: "不读",
  weekTotal: (total: number, books: string): string => `这周共读 ${total} 页：${books}`,
  bookPages: (short: string, pages: number): string => `${short} ${pages}`,
  legendPages: (short: string, pages: number): string => `${short} ${pages} 页`,
  weekday: (weekday: string): string => `周${weekday}`,
  empty: "这周没有排书",
};
