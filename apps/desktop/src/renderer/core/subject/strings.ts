/** 科目页文案：章 / 知识点视图共用，界面层不写散落中文。 */
export const subjectStrings = {
  tabs: { chapters: "章节", concepts: "知识点", ask: "问这门课", materials: "资料" },
  summary: (done: number, left: number, last: string | null, afterLeft: number): string =>
    [
      `讲过 ${done} 次`,
      left > 0 ? `还剩 ${left} 次${last ? `（排到 ${last}）` : ""}` : "全部讲完",
      afterLeft > 0 ? `课后读没读 ${afterLeft} 条` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  chapterDone: (ids: string[]): string => `✓ ${ids.join(" ")}`,
  chapterPlanned: (items: string[]): string => `○ ${items.join(" · ")}`,
  chapterPartial: (label: string): string => `◐ 讲到 ${label}`,
  skip: (dest: string): string => `不排：${dest}`,
  noPages: "页码没记",
  outside: "课外",
  noBook: "这门课没有主线教材，按课次列",
  noCourse: "还没排课，跟总控说「给这门课排课」",
} as const;
