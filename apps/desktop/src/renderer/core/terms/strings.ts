/** 术语悬停与「术语」页签（terms-1208）的全部文案。 */
export const termStrings = {
  tab: (n: number) => `术语 ${n}`,
  fresh: "这节课的新词",
  used: "这节用到的旧术语",
  usedHint: "库里有概念页",
  empty: "这节还没有用到库里的术语。",
  foot: "点一个词看完整讲解",
  openPage: "打开概念页 →",
  ask: "问这门课 →",
  meta: (subject: string, lesson: string | null, date: string | null) =>
    [subject, lesson, date === null ? null : `${date.slice(5)} 学过`].filter((x) => x !== null).join(" · "),
  noDefinition: "这个词还没有一行定义，打开概念页看。",
} as const;
