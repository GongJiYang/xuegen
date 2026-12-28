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
  skip: (reason: string): string => (reason ? `不学：${reason}` : "不学"),
  unplanned: "未排课",
  noPages: "页码没记",
  outside: "课外",
  noBook: "这门课没有主线教材，按课次列",
  noCourse: "还没排课，跟总控说「给这门课排课」",
  loading: "科目页加载中…",
  failed: "科目页读不到，稍后再试",
  continue: "接着上课",
  lessonDone: (id: string, date: string): string => `✓ ${id} · ${date}`,
  lessonPlanned: (id: string, date: string): string => `○ ${id} · ${date}`,
  lessonPartial: (id: string): string => `${id} · 讲了一半`,
  studyLesson: "上这节 →",
  afterRead: (pages: string, date: string): string => `课后读 ${pages} · ${date}`,
  searchConcepts: "搜知识点",
  knowledge: "知识点",
  cite: "出处",
  whichLesson: "哪次课",
  askIntro: "按这一科的库内容回答；库外的会标明。",
  askSend: "问 →",
  askedBefore: "问过的",
  materialsTop: "科目资料",
  materialsTitle: (subject: string): string => (subject === "" ? "科目资料" : `${subject} · 科目资料`),
  backToCanvas: "回到画布",
  askWhen: (today: boolean, date: string, time: string): string =>
    today ? `今天 ${time}` : `${date.slice(5)} ${time}`,
  shelf: "去书房 →",
  noTextbook: "没有主线教材",
} as const;
