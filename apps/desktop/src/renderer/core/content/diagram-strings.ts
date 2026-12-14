export const diagramStrings = {
  title: "图",
  kind: (kind: string) => `· ${kind}`,
  save: "存进概念页",
  saved: "已交给学根",
  zoom: "放大",
  close: "关闭",
  savePrompt: (code: string) =>
    `把下面这张图存进它讲的那个知识点的概念页「## 图」一节（没有这一节就新建），jj 记一笔：\n\n\`\`\`mermaid\n${code}\n\`\`\``,
} as const;
