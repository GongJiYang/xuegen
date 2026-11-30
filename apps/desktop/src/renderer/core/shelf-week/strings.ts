/** 书房「这周每天读多少页」（shelf-pacing-1130.html ①）。core/strings.ts 已到上限，所以单放。 */
export const shelfWeekStrings = {
  cap: (cap: number): string => `每天 ${cap} 页`,
  slot: { planned: "自读", free: "自读", guided: "导读" } as const,
  legend: (short: string, slot: string): string => `${short} ${slot}`,
  other: "其他",
  pages: (n: number): string => `${n} 页`,
  dayHead: (date: string, weekday: string): string => `${date.slice(5)} 周${weekday}`,
  nothing: "不读",
  over: (cap: number): string => `超过 ${cap} 页`,
  summary: (min: number, max: number, over: number, cap: number): string =>
    over > 0 ? `这周每天读 ${min}–${max} 页，${over} 天超过 ${cap} 页` : `这周每天读 ${min}–${max} 页，都不超过 ${cap} 页`,
  empty: "这周没有排书",
};
