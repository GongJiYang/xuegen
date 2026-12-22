import { defineConfig } from "vitepress";
import { fileURLToPath } from "node:url";
import { loadFeatureItems } from "./sidebar.mjs";

/**
 * 中文本地搜索：minisearch 默认按空白切词，中文整段会变成一个词条，搜不到。
 * 这里先按空白 / 标点切成小块，再把含中日韩字符的小块拆成「单字 + 相邻两字」：
 * 单字照顾单字查询，两字照顾词语查询（「复习」「收课」）。
 *
 * 注意：VitePress 会把 tokenize 函数源码序列化进页面（`_vp-fn_…`）后在浏览器里 eval，
 * 所以函数体只能用自己声明的局部变量，不能引用模块级常量（那样会变成 undefined）。
 */
function tokenizeText(text: string): string[] {
  const tokens: string[] = [];
  const cjk = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/;
  for (const chunk of text.split(/[\s\p{P}\p{S}]+/u)) {
    if (chunk === "") continue;
    if (!cjk.test(chunk)) {
      tokens.push(chunk.toLowerCase());
      continue;
    }
    const chars = Array.from(chunk);
    tokens.push(...chars);
    for (let i = 0; i + 1 < chars.length; i += 1) {
      tokens.push(chars[i] + chars[i + 1]);
    }
  }
  return tokens;
}

export default defineConfig({
  title: "学根文档",
  description: "学根（xuegen）桌面版的功能说明与架构图",
  lang: "zh-CN",
  base: "/xuegen/",
  srcExclude: ["**/node_modules/**", "graph-data/**"],
  rewrites: { "ui-catalog.md": "ui-catalog-guide.md" },
  themeConfig: {
    nav: [
      { text: "首页", link: "/" },
      { text: "功能清单", link: "/FEATURES" },
      { text: "技能地图", link: "/skills" },
      { text: "设计准则", link: "/principles" },
      { text: "设计稿", link: "/designs" },
      // 不是 VitePress 页面，而是 Pages 上同级的 /xuegen/graph/（看板演示构建的产物）。
      // 写 `/graph/`，VitePress 会把 base 拼在前面，正好落到 /xuegen/graph/；
      // 它不归 SPA 路由管，`target: "_self"` 保证在当前标签页打开。
      { text: "架构图", link: "/graph/", target: "_self" },
    ],
    sidebar: [
      {
        text: "概览",
        items: [
          { text: "首页", link: "/" },
          { text: "功能清单", link: "/FEATURES" },
          { text: "技能地图", link: "/skills" },
          { text: "学习框架", link: "/framework" },
          { text: "设计准则", link: "/principles" },
          { text: "设计稿", link: "/designs" },
          { text: "界面样式目录", link: "/ui-catalog-guide" },
        ],
      },
      {
        text: "功能",
        items: loadFeatureItems(fileURLToPath(new URL("..", import.meta.url))).filter(
          (item) => item.link !== "/framework",
        ),
      },
    ],
    outline: { label: "本页目录" },
    docFooter: { prev: "上一页", next: "下一页" },
    lastUpdated: {
      text: "最后更新于",
      formatOptions: { dateStyle: "short", timeStyle: "short" },
    },
    darkModeSwitchLabel: "深色模式",
    lightModeSwitchTitle: "切换到浅色模式",
    darkModeSwitchTitle: "切换到深色模式",
    sidebarMenuLabel: "目录",
    returnToTopLabel: "回到顶部",
    langMenuLabel: "切换语言",
    externalLinkIcon: true,
    skipToContentLabel: "跳到正文",
    search: {
      provider: "local",
      options: {
        translations: {
          button: {
            buttonText: "搜索文档",
            buttonAriaLabel: "搜索文档",
          },
          modal: {
            displayDetails: "显示详情",
            resetButtonTitle: "清除条件",
            backButtonTitle: "返回",
            noResultsText: "没有找到结果",
            footer: {
              selectText: "选择",
              selectKeyAriaLabel: "回车",
              navigateText: "切换",
              navigateUpKeyAriaLabel: "上箭头",
              navigateDownKeyAriaLabel: "下箭头",
              closeText: "关闭",
              closeKeyAriaLabel: "Esc",
            },
          },
        },
        miniSearch: {
          options: {
            tokenize: tokenizeText,
            processTerm: (term: string) => term.toLowerCase(),
            searchOptions: {
              fuzzy: 0.2,
              prefix: true,
              boost: { title: 4, text: 2, titles: 1 },
            },
          },
        },
      },
    },
  },
});
