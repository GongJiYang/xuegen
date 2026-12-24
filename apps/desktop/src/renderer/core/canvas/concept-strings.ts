export const conceptStrings = {
  placeOnCanvas: "把学过的放到画布",
  placeHint: (count: number): string => `${count} 个知识点，一页一张卡`,
  openCanvas: "打开画布",
  supplement: (count: number): string => `补上新学的 ${count} 页`,
  placing: "正在放…",
  placedToast: (count: number): string => `放好了 ${count} 张 · 课程页和知识点都没动`,
  supplementedToast: (count: number): string => `补上了 ${count} 张`,
  lessonLearned: (lesson: string): string => `第 ${lesson} 课学的`,
  expand: "展开全文",
  collapse: "收起",
  openOriginal: (range: string, kind?: "book" | "paper" | "web" | "article" | null): string => {
    const word = kind === "book" ? "原书" : "原文";
    return `看${word} ${range}`;
  },
  openOriginalTitle: (range: string): string => `打开原文（${range}，不跳页）`,
  openLessonSession: "看那节课的对话",
  openInObsidian: "在 Obsidian 打开",
  pageMissing: "这一页找不到了",
  removeCard: "拿掉这张卡",
  removedToast: "拿掉了 · 知识点还在库里",
  related: (count: number): string => `相关 ${count}`,
  relatedMenuLabel: "相关知识点",
  learned: "学过",
  loading: "读取中",
} as const;
