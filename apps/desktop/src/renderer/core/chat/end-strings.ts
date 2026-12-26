const PROMPT = /^下课了：(.*?)。学习记录骨架已写（([\s\S]+)）。请照/;

export const endStrings = {
  end: "下课",
  endHint: "记下这节课，小结和打勾交给学根在后台写",
  more: (label: string): string => `${label}的更多选项`,
  onlySummary: "只总结（不下课）",
  onlyCards: "只制卡",
  undo: "撤销下课",
  title: (lesson: string) => `下课了 · ${lesson}`,
  recorded: (time: string) => `学习记录已记下（${time}），还没打勾`,
  recordedDone: (time: string) => `学习记录已记下（${time}）`,
  next: (id: string, date: string) => `下一节 ${id} · ${date}`,
  working: "学根在后台看完成条件、写小结和卡片草稿……可以先去别处",
  waiting: "等你点头：答一句，学根才接着写",
  done: "学根补完了，见下面",
  doneHere: "学根补完了",
  failed: "学根中途停了，没补完",
  barWorking: "学根在后台写小结，可以先去别处",
  barWaiting: "等你点头：在下面答一句",
  expand: "展开",
  collapse: "收起",
  endFailed: (message: string) => `没下成课：${message}`,
  prompt: (lesson: string, heading: string) => `下课了：${lesson}。学习记录骨架已写（${heading}）。请照 course 技能「下课之后」在后台补完：按证据判断勾不勾、写小结和仍待验证、起草卡片（按 wiki-save「课程卡」），最后两三句告诉我结果。`,
} as const;

export function endPromptFields(body: string): { lesson: string; heading: string } | null {
  const match = PROMPT.exec(body.trim());
  const lesson = match?.[1];
  const heading = match?.[2];
  return lesson !== undefined && lesson !== "" && heading !== undefined && heading !== ""
    ? { lesson, heading }
    : null;
}
