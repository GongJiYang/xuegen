export const boardStrings = {
  planbook: {
    missed: "没学",
    todayEmptyNote: "今天没有安排。想学哪科，点左边的科目打开画布。",
    todayItemsNote: "想学哪科，点左边的科目打开画布。",
  },
  startSubject: {
    title: "从一个科目开始",
    body: "写上想学什么，建好就打开它的画布，把书放进去就能学。",
    placeholder: "科目名，比如 操作系统",
    submit: "新建科目",
    empty: "先写一个科目名",
    failed: (reason: string): string => `没建成：${reason}`,
    unknown: "不知道原因",
  },
} as const;
