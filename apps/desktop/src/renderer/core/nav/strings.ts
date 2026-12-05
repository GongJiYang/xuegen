/** 侧栏文案（总控改版，设计稿 control-chat-first-1205）。core/strings.ts 已到上限，单放。 */
export const navStrings = {
  brand: "学根",
  label: "导航",
  today: "今天",
  planbook: "计划本",
  shelf: "书房",
  shelfProgress: "每本书的进度",
  domain: "领域",
  cards: "卡片",
  courses: "课程",
  skills: "技能与设置",
  collapse: "收起侧栏",
  expand: "展开侧栏",
  backToChat: "和总控聊",
  busy: "回答中…",
  /** 今天页对话里折起来的一行「改了计划：…」（总控改版 3/7 ①）。 */
  changesFold: (count: number): string => `改了计划：${count} 处`,
} as const;
