export const lessonViewStrings = {
  title: "上课视图",
  caption: "学习卡怎么显示。新开的课和已开的课都会跟着变。",
  views: {
    chat: { name: "对话式", description: "学习卡画在对话里，和以前一样往下滚。" },
    canvas: { name: "画布", description: "学习卡、提问、笔记都是画布上的节点，可以拖动、连线、上色。" },
  },
  layouts: {
    scroll: { name: "卷轴文章", description: "正文像一页页纸从上往下排，提问和笔记贴在段落旁。" },
    board: { name: "白板", description: "每节一张卡从左往右排，提问和笔记挂在卡下面。" },
    mindmap: { name: "思维导图", description: "这节课是根，各节是分支，提问和笔记是叶子。" },
  },
  layoutTitle: "画布布局",
  enabled: "启用",
  notReady: "还在做",
  default: "默认",
};
