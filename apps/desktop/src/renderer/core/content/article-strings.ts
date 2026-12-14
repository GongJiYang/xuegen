export const articleStrings = {
  title: "文章写好了",
  line: (title: string): string => `文章：${title}`,
  meta: (words: number): string => `约 ${words} 字`,
  where: (path: string): string => `存在 ${path}`,
  open: "打开",
  ask: "把这个会话移到回收站？",
  trash: "移到回收站",
  keep: "留着",
  trashed: "已移到回收站（30 天内可在侧栏「其他 › 回收站」恢复）",
  kept: "留着了",
  broken: "文章信息读不出来",
} as const;
