# 界面架构：可替换的皮肤（Skin）

目标：界面会频繁更换。换一套 UI 只新增一个皮肤目录，不改动对话逻辑、协议、状态与数据；运行时可在菜单中切换，切换时对话状态不丢失。

## 1. 分层

```text
src/renderer/
├── core/                    皮肤无关：逻辑、数据、文案、内容解析（不得包含任何样式）
│   ├── chat/                useChat、chat-reducer（纯函数）、事件 → 视图模型
│   ├── board/               课程 / 阅读 / 卡片的视图模型（第 2 批起）
│   ├── content/             Markdown 解析管线（remark/rehype 插件、callout 识别、代码块语言 → 内容类型）
│   ├── motion/              动效意图 API（见第 4 节），减少动效判断
│   ├── settings/            界面设置（当前皮肤、正文字体与字号），经 preload 读写
│   └── strings.ts           全部界面文案（皮肤共享，皮肤不得自带文案）
├── skins/
│   ├── contract.ts          皮肤契约：类型定义（唯一真相源）
│   ├── registry.ts          皮肤登记表：id → 懒加载函数
│   ├── bare/                参照皮肤：无样式的语义 HTML，用于契约测试与兜底
│   └── chicago/             第一套设计皮肤（经典 Mac OS 黑白像素）
├── test-fixtures/           契约测试用的固定样例数据
└── App.tsx                  只做：读取设置 → 加载皮肤 → 把 core 的数据交给皮肤
```

依赖方向：`skins/* → core`，`core` 不得 import 任何皮肤；皮肤之间互不 import。

## 2. 皮肤契约（`skins/contract.ts`）

```ts
export interface SkinDefinition {
  id: string;            // kebab-case，永不复用，例如 "chicago"
  name: string;          // 展示名，例如 "Chicago"
  version: string;       // 皮肤自身版本，改视觉就升版本
  description: string;   // 一句话风格说明
  load(): Promise<SkinModule>;   // 懒加载：样式与组件只在选中时加载
}

export interface SkinModule {
  stylesheet?: () => Promise<unknown>;   // import("./skin.css")，作用域见第 3 节
  slots: SkinSlots;
  motion: MotionPreset;                   // 见第 4 节
  content: ContentRenderers;              // 表格、代码块、公式、mermaid、callout 的呈现
}

export interface SkinSlots {
  Shell: ComponentType<ShellProps>;             // 整体布局与菜单（必须提供「外观」切换入口）
  Thread: ComponentType<ThreadProps>;           // 对话流容器
  UserMessage: ComponentType<UserMessageProps>;
  AssistantMessage: ComponentType<AssistantMessageProps>;
  ToolActivity: ComponentType<ToolActivityProps>;
  Thinking: ComponentType<ThinkingProps>;
  Exercise: ComponentType<ExerciseProps>;       // > [!question] 检验题
  Composer: ComponentType<ComposerProps>;
  ModelPicker: ComponentType<ModelPickerProps>;
  Notice: ComponentType<NoticeProps>;           // 错误 / 提示（含未登录、未同步）
  BoardPanel: ComponentType<BoardPanelProps>;   // 第 2 批前可为占位
  NotesPanel: ComponentType<NotesPanelProps>;   // 第 3 批前可为占位
}
```

规则：

- 所有 `*Props` 只包含 core 提供的视图模型与回调，不含任何样式参数。新增插槽或字段时，`bare` 皮肤必须同步实现，否则契约测试失败。
- 皮肤内部可以自由拆分组件，但只通过 `SkinModule` 对外暴露。
- 文案一律来自 `core/strings.ts`；皮肤只决定怎么呈现。
- 内容管线（是否为表格、公式、检验题）在 core 解析一次，皮肤只渲染结果，保证换皮后内容语义不变。

## 3. 样式隔离

- core 不使用任何样式框架。全局只有极小的 reset。**移除 Tailwind 与 shadcn**（它们的全局 preflight 会和皮肤样式冲突）。
- 每个皮肤的样式限定在根节点作用域下：`<html data-skin="chicago">`，皮肤 CSS 的所有选择器都以 `[data-skin="chicago"]` 开头（用 PostCSS 自动加前缀或手写，二选一并在皮肤文档中注明）。
- 皮肤自带的字体、图标、第三方 CSS（如 system.css）放在皮肤目录内，随皮肤懒加载。第三方 CSS 若有全局选择器，必须在导入时加作用域前缀。
- 切换皮肤 = 改 `data-skin` + 加载新皮肤模块；旧样式因作用域不再生效。

## 4. 动效：意图与预设分离

core 只声明「发生了什么」，皮肤决定「怎么动」：

```ts
export type MotionIntent =
  | "appear"     // 新元素出现（消息、窗口、对话框）
  | "confirm"    // 操作确认（按钮按下、选择菜单项）
  | "busy"       // 进行中（思考、工具运行）
  | "expand" | "collapse"
  | "progress"   // 数值变化（进度、计数）
  | "alert";     // 出错

export interface MotionPreset {
  run(intent: MotionIntent, target: Element, detail?: MotionDetail): MotionHandle; // 可取消
}
```

- 组件统一通过 `useMotion(intent, ref, deps)` 触发，不直接调用 GSAP 或写 CSS 动画。
- 减少动效（`prefers-reduced-motion`）在 core 统一判断：开启时 core 不调用预设的 `run`，直接让元素处于终态；`busy` 改为静态指示。
- 动效库只在皮肤内部使用（GSAP 可选），core 不依赖 GSAP。
- 原则：**整体极简、专注阅读**；动效只用于细节的微交互，不做入场编排、不做滚动驱动的装饰动画。

## 5. 切换与持久化

- 设置保存在 `~/.xuegen/desktop.json`（`{ "skin": "chicago", "bodyFont": "pixel", "bodyScale": 2 }`），由主进程读写，经 preload 暴露 `getSettings/setSettings`；渲染进程不直接访问文件。
- 入口：每个皮肤的 Shell 必须提供「外观」菜单或等价入口，列出登记表中的全部皮肤。开发模式另有快捷键 `⌘⇧K` 循环切换。
- 切换不重建 core 状态：`useChat` 等控制器位于皮肤之上，切换只替换呈现层。
- 未知或加载失败的皮肤 id：回退到 `bare` 并显示提示，不白屏。

## 5a. 上课视图插件

上课有两种视图：对话式（对话里插 `ArticleBlock`）和画布。注册表在 `core/lesson-views/registry.ts`：`LessonViewId` 只有 `chat` / `canvas`；画布布局 `scroll` 可用，`board`、`mindmap` 标 `ready: false`。

- 偏好存在 Bear 的 `skinOptions`：`lessonView`（选的视图）、`lessonLayout`（画布布局）、`lessonViewsOff`（关掉的视图，逗号分隔）。`activeLessonView` 选法：没有学习卡就回 `chat`，否则用偏好里的视图；选中的视图在 `off` 里也回 `chat`。
- 画布 core 在 `core/lesson-canvas/`：`state.ts` 管动作；`graph.ts` 由学习卡、段落提问、输入框提问、笔记和连线派生节点与边；`layout-scroll.ts` 排卷轴布局；`viewport.ts` 算平移缩放；`use-live-view.ts` 拖动平移只改 DOM、按帧合批；`edges.ts` 算连线路径（`edgePath` / `edgeSpotPath`）。状态存进会话自定义条目 `xuegen.lesson-canvas`，经 lesson-call 的 `canvas-load` / `canvas-save` 读写，请求带会话 id。提问贴在第几节和提问卡编号存进会话自定义条目 `xuegen.lesson-asked`（`{ entryId, askId, cardN }`），重开按它读回；提问卡编号取 `askId`，旧条目取 `entryId`。
- Bear 画布在 `skins/bear/canvas-*.tsx`：本体 `canvas-view`、节点 `canvas-nodes` / `canvas-think`、工具层 `canvas-tools-layer`、节点工具条 `canvas-node-tool`、选字浮条 `canvas-selection-tool`、连线拖动 `canvas-link-drag`、线工具条 `canvas-link-tool`。
- 画布插件（#571 9p2）：`core/canvas/plugins-context.ts` 的 `CanvasPluginsContext` / `CanvasPluginsProvider` / `useCanvasPlugin(id)` 按每张画布的 `doc.xuegen.plugins` 算四个开关（没有 Provider 时返回 `true`）；`skins/bear/canvas-plugins-menu.tsx` 是右上角「插件」按钮和弹出卡，文案在 `core/canvas/plugins-strings.ts`，开关只写 `xuegen.plugins`。讲课 / 提问 / 自动连线 / 找资料的界面入口和请求都在各自组件 / hook 里听这个 context，后台 `agent/canvas-teach` 的 `prepare` 与 `agent/canvas-link` 也听开关。
- 画布页（#571）与学根自己连线：`skins/bear/canvas-page*.ts(x)` 负责画布页组装；`canvas-edges.tsx` / `canvas-card-link.tsx` / `canvas-link-why.tsx` / `canvas-page-links.ts` / `canvas-page-node-cache.ts` 负责线、标签、卡片小标、理由小卡与缓存；`canvas-edge-spotlight.tsx` / `core/canvas/edge-focus.ts` 负责看某条线时其余变淡、连线浮到上面和指路动画的悬停 / 固定计时与 DOM 标记；`core/canvas/link-store.ts` / `link-view.ts` 负责连线请求与纯函数。 画布「找资料」由 `skins/bear/canvas-find-card.tsx` / `canvas-find-body.tsx` / `canvas-find-row.tsx` / `canvas-page-find.ts` 负责临时小卡、拖动、放进来与 `flow` 连线，逻辑在 `core/canvas/find-store.ts` / `find-view.ts` / `find-strings.ts`（不写画布文件）；「去填密钥」经 `ShellNavContext.openKeys` 打开「模型与密钥」并滚到 Exa 一行（`KeysFocusContext`，见 `shell-providers.tsx` / `use-keys-focus.ts`）。概念卡（#571 8b）由 `skins/bear/canvas-concept-node.tsx` / `canvas-related-menu.tsx` / `canvas-page-concepts.ts` 与 `core/canvas/concept-view.ts` / `concept-strings.ts` 负责（展开现读概念页、正文去掉来源说明引用、相关知识点菜单、资料小节「学过」、按日期找会话（同一天再按课次）、删除撤销），科目页按钮 `skins/bear/subject-canvas-action.tsx` 与 `core/canvas/use-course-canvas.ts` 负责 `canvas.fromCoursePreview` / `canvas.fromCourse`。
- 性能约定（4r1–4r4a）：拖动、平移、连线预览只改 DOM，不改 React state；节点内容 `memo`，按卡收窄 props（`canvas-node-scope.ts`）；Markdown 走 `markdown-cache.ts` 缓存；布局读取放 rAF。
- 以后：一科一张画布（#571）会把「一次课的画布」变成科目画布上的一个区域。

## 6. 质量保障

- **契约测试**：遍历登记表中每个皮肤，用固定样例渲染所有插槽（jsdom + React Testing Library），断言不抛错、关键可访问性角色存在（按钮、输入框、对话框等）。
- **验收**：在库副本上 `npm run proof -- start` 开真实窗口截图。
- **新皮肤的完成定义**：`SKIN-LEDGER.md` 第二节每一行都做到并在真实窗口验过；契约测试通过；真实窗口中每个插槽都有设计；`docs/desktop/skins/<id>.md` 写明风格、令牌、组件映射与微交互；在 `skins/README.md` 登记。

## 7. 命名

每套界面都有名字，登记在 `docs/desktop/skins/README.md`：id 一经使用不再复用；视觉改动升版本号；退役的皮肤保留登记记录（标注「已退役」）但可删除代码。
