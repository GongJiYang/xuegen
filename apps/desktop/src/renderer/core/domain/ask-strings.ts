/** 问答会话顶上的文案（ask-1207 ①）。 */
export const askStrings = {
  scopePill: "只答这一科",
  scope: (pages: number): string => `按库里 ${pages} 个知识点回答；库外的会在开头说明。`,
  concepts: "知识点表 →",
  emptyTitle: (title: string): string => `问${title}里的词或概念`,
  emptyNote: "忘了的词、两个概念差在哪、某次课讲过什么，都可以问。",
  placeholder: (title: string): string => `问${title}里的词或概念…`,
} as const;
