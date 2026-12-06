/** 多学 / 补课重排（subject-page-1206 ⑥）的全部文案。 */
export const compactStrings = {
  /** 收课后的按钮。 */
  ahead: (id: string) => `接着学 ${id} →`,
  aheadHint: "在这个会话里接着讲下一节，讲完照常收课",
  aheadPrompt: (id: string) => `接着学下一节 ${id}：照 course 技能「接着学下一节」做，这节讲完照常收课。`,
  wrapUp: "今天到这里",
  wrapUpHint: "看看后面的课要不要往前排；点确认才改课程页",
  /** 科目页章节表。 */
  studyAhead: "多学这节 →",
  /** 预览弹框。 */
  title: "多学了：后面的课往前排？",
  colLesson: "课次",
  colBefore: "原来",
  colAfter: "改后",
  folded: (first: string, last: string) => `… ${first}–${last} 同样往前挪`,
  end: (before: string, after: string) => `结课 ${before} → ${after}；周期不动。`,
  forward: "往前排（默认）",
  keep: "日期不动，空出那天",
  keepFreed: (days: string) => `日期不动，空出 ${days}`,
  keepNote: "只记完成，后面的课日期都不变。",
  nothing: "后面的课不用挪。",
  cancel: "取消",
  confirm: "确认",
  ok: "知道了",
  applying: "正在改…",
  failed: (error: string) => `没改成：${error}`,
} as const;
