export const pyramidStrings = {
  title: "学到哪了",
  tab: "结构",
  summary: (subject: string, lessons: number, concepts: number, today: number) =>
    `学到哪了 · ${subject} · 学过 ${lessons} 课 · ${concepts} 个知识点${today > 0 ? ` · 今天 +${today} 节` : ""}`,
  levels: ["科目", "章", "节", "知识点"] as const,
  rest: (from: string, to: string) => (from === to ? `${from} 未学` : `${from}–${to} 未学`),
  more: (n: number) => `+${n}`,
  todayTag: "今天",
  path: (parts: string[]) => parts.join(" › "),
  levelLine: (path: string) => `层级：${path}`,
  expand: "放大",
  collapse: "收起",
  open: "展开",
  close: "关闭",
  count: (n: number) => `（${n}）`,
  doneSections: (n: number) => `已学 ${n} 节`,
} as const;
