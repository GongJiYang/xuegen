export const DRAW_TYPES = ["流程图", "对比图", "时序图", "思维导图", "概念关系图"] as const;

export type DrawType = (typeof DRAW_TYPES)[number];

export const drawStrings = {
  draw: (type: string) => `按刚才讲的内容画一张 ${type}`,
  article: "把这次学的写成一篇文章存进库",
  drawPrompt: (type: string) => `/skill:diagram 按 diagram 技能「/画图 选类型」画一张${type}，内容用刚才讲的。`,
  articlePrompt: "/skill:article /总结成文：把这次会话学的写成一篇文章，按 article 技能「写成文章」存进库。",
} as const;
