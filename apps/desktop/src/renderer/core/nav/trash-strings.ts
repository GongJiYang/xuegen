export const trashStrings = {
  title: "回收站",
  nav: (count: number): string => (count === 0 ? "回收站" : `回收站 · ${count}`),
  intro: "移到这里的会话 30 天后自动删除；恢复后回到原来的位置",
  daysLeft: (days: number): string => `还剩 ${days} 天`,
  restore: "恢复",
  subjectsGroup: "科目",
  subjectsNote: "学习记录和排期都在，恢复后回到原来的位置",
  sessionsGroup: "会话",
  empty: "回收站是空的",
  loadFailed: (message: string): string => `回收站读不出来：${message}`,
} as const;
