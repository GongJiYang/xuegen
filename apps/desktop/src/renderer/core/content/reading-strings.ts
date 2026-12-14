export const readingStrings = {
  title: (topic: string): string => `扩展阅读 · ${topic}`,
  add: "加进书房待读",
  added: "已交给总控",
  open: "打开",
  addPrompt: (title: string, url: string, topic: string): string =>
    `把这篇加进书房待读：《${title}》 ${url}（来自「${topic}」的扩展阅读）`,
  broken: "这份扩展阅读读不出来",
  find: "找扩展阅读",
  findPrompt: (concept: string): string => `给「${concept}」找几篇值得读的扩展文章`,
} as const;
