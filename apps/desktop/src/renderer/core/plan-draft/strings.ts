/** 课程草稿卡（plan-map-1208 ②）的全部文案。 */
export const planDraftStrings = {
  heading: (title: string) => `课程草稿 · ${title}`,
  unsaved: "还没写进库",
  rowSubject: "科目",
  rowPlace: "放在哪",
  rowLessons: "课次",
  rowSchedule: "排期",
  newSubject: (name: string) => `新科目，接受后在侧栏建「${name}」文件夹`,
  placeRoute: (cycle: string) => `按路线：${cycle} 主项`,
  placeRouteLine: "开那个周期时再建课，现在只记成主线资料",
  placeNow: "现在就学（不进路线）",
  placeNowLine: (days: string) => `${days}上课`,
  placeShelf: "只放进书房",
  placeShelfLine: "不排课，想读再读",
  lessons: (n: number) => `${n} 次课`,
  gaps: (list: string) => `；${list} 列进「明确缺口」`,
  showLessons: "看课次",
  hideLessons: "收起课次",
  lessonPages: (from: number, to: number) => (from === to ? `p.${from}` : `pp.${from}–${to}`),
  scheduleRoute: (cycle: string) => `开 ${cycle} 时按周模板排`,
  scheduleNow: (days: string, weeks: number | null) => (weeks === null ? days : `${days} · 约 ${weeks} 周`),
  deadline: (date: string) => ` · 截止 ${date}`,
  acceptRoute: "接受，记进路线",
  acceptNow: "接受，建课",
  acceptShelf: "接受，放进书房",
  edit: "改一下再说",
  editHint: "在下面说要怎么改（比如「一周上三次」「删掉第 8 章」），学根改好草稿再给你看。",
  drop: "不要了",
  broken: "这份草稿读不出来",
  failed: (error: string) => `没改成：${error}`,
  /** 代发给学根的话（后面带 ⟦xuegen:plan-accept|slug|标题⟧）。 */
  acceptPrompt: (slug: string, placeLabel: string) =>
    `接受课程草稿 ${slug}，放在「${placeLabel}」。照 plan-intake 技能第 4 步做；去处和草稿不同就先改草稿再接着做。`,
} as const;

/** sun…sat → 周日…周六。 */
export const WEEKDAY_LABEL: Record<string, string> = { sun: "周日", mon: "周一", tue: "周二", wed: "周三", thu: "周四", fri: "周五", sat: "周六" };
