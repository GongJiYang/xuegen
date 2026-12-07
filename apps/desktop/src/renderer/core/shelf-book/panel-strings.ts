/** 书的会话右栏（分段 | 要点）的文案（shelf-1206 ②，12-07 改定右栏）。 */
export const bookPanelStrings = {
  tabRows: (unit: "段" | "节"): string => (unit === "段" ? "分段" : "目录"),
  tabDigests: (n: number): string => (n > 0 ? `要点 ${n}` : "要点"),
  noRows: "这本书还没有分段或目录",
  noDigests: "还没写过要点",
  legend: "✓ 读过 · ● 今天 · 点一段 = 在输入框里问这段",
  askSegment: (index: number, title: string, pages: string): string => `讲讲第 ${index} 段「${title}」（${pages}）`,
  askSection: (label: string, title: string, pages: string): string => `讲讲 ${label}「${title}」（${pages}）`,
  loading: "正在读这本书…",
  failed: "读不到这本书的分段",
  digestLoading: "正在读要点…",
  emptyTitle: (short: string): string => `问《${short}》`,
  emptyLoadingTitle: "问这本书",
  emptyNote: "只按这本书回答，带书内页码。点右边一段，或直接问。",
} as const;
