export const articleStrings = {
  cardLabel: (n: number) => `第 ${n} 张`,
  pages: (from: number, to: number) => (from === to ? `原书 p.${from}` : `原书 pp.${from}–${to}`),
  earlier: (n: number) => `前 ${n} 张`,
  next: "下一张 →",
  writing: "在写下一张…",
  check: "小题",
  reviewing: "在对照原书",
  reviewOk: "✓ 已对照原书",
  reviewDoubt: (n: number) => `${n} 处存疑`,
  reviewSkipped: "没对照原书",
  asked: (n: number) => `问 ${n}`,
} as const;
