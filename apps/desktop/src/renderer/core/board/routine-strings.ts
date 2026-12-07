/** 每日必做：总控面板、今日卡和侧栏页共用的文案（设计 routine-1205 ①②③）。 */
export const routineStrings = {
  /** The panel tile's sub / hover text. */
  tileSub: "每日必做",
  /** The 今日卡 checkbox's aria-label action for a not-yet-done row. */
  check: "勾掉",
  /** 每日必做页的标题与说明。 */
  pageTitle: "每日必做",
  pageSub: "每天要做的事 · 拖动排序；点星期切换哪天做",
  addPlaceholder: "加一条，例如「读英文 10 分钟」",
  add: "添加",
  remove: "删除",
  confirmRemove: (name: string): string => `删除「${name}」？以前的打勾记录保留`,
  duplicate: "已经有同名的一条了",
  empty: "写下每天要做的小事，例如背单词、锻炼。",
  weekTitle: "最近 7 天",
  weekSub: "绿 = 做了，灰 = 没做，虚线 = 那天不用做",
  dayNames: ["一", "二", "三", "四", "五", "六", "日"] as const,
  cellTitle: (date: string, state: "done" | "miss" | "off"): string =>
    `${date.slice(5)} · ${state === "done" ? "做了" : state === "miss" ? "没做" : "不用做"}`,
  /** 技能与设置最上面那条入口。 */
  ankiTitle: "Anki 卡片",
  ankiHint: "同步、看到期数、新卡片",
  ankiOpen: "打开 →",
  ankiBack: "← 返回",
} as const;
