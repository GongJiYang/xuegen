/** 科目页「讲义」页签文案（#414 4/4）。界面层不写散落中文。 */
export const lectureStrings = {
  tab: "讲义",
  pickHint: "勾选要整理的原文",
  picked: (n: number): string => `已选 ${n} 份原文`,
  go: "整理成讲义",
  stateDone: "讲义 ✓",
  stateRaw: "原文已存",
  noLesson: "未记课次",
  notesHead: "已写好的讲义",
  empty:
    "勾选左边的原文，点「整理成讲义」。可以一次选几份：一节课分在几个会话里、或想把几次课合成一篇都行。没整理的也能点「原文」直接看。",
  none: "这一科还没有上课原文：收课时会自动存。",
  viewNote: "讲义",
  viewRaw: "原文",
  openRaw: "原文 ↗",
  meta: (dates: string): string => `整理自 ${dates} 的上课原文`,
} as const;
