export const canvasStrings = {
  saveFailed: "画布没存上，过一会儿再试",
  think: "想一想",
  hintPrefix: "提示：",
  thinkPlaceholder: "写一句就行，↵ 交",
  askHead: (cardN: number, paragraph: number) => `问 · 第 ${cardN} 节 第 ${paragraph} 段`,
  questionHead: (cardN: number) => `问 · 第 ${cardN} 节`,
  note: "笔记",
  node: "节点",
  closeAsk: "删除这段提问",
  remove: "删除",
  notePlaceholder: "写点什么…",
} as const;
