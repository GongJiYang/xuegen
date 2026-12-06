/**
 * Fixed samples for the skin gallery.
 *
 * The gallery renders every slot and every content kind with these, so a skin can
 * be reviewed (and screenshotted) without sending a model request. The Markdown
 * covers each node kind the content pipeline classifies.
 */

import type { ChatMessage, ModelInfo, ToolCallView } from "@shared/protocol.js";
import type { CourseIntro } from "../core/board/course-intro.js";
import type { QuestionState } from "../core/exercise/answer-state.js";
import type { AnswerPanelView } from "../core/exercise/view.js";

export const SAMPLE_MARKDOWN = `## 二次函数的图像

**行内公式**：质能方程 $E=mc^2$，以及简单的二次函数 $y = ax^2 + bx + c$。

**块公式**：

$$
\\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}
$$

**表格**：

| 语言 | 类型 | 用途 |
| --- | --- | --- |
| TypeScript | 静态 | 界面与协议 |
| Markdown | 文本 | 学习状态唯一真相源 |

**Mermaid 图**：

\`\`\`mermaid
graph TD
  A[单赋值存储] --> B[合一]
  B --> C[数据流变量]
  A --> D[可变单元]
  style B fill-pattern
\`\`\`

**代码块**：

\`\`\`typescript
export function add(a: number, b: number): number {
  return a + b;
}
\`\`\`

**终端字符图**（设计稿「用图看一遍」）：

\`\`\`
┌───────┐   ┌───────┐   ┌───────┐
│ X = Y │──▸│ Y = 3 │──▸│ X = 4 │
└───────┘   └───────┘   └───────┘
  合一：X≡Y       绑定：X,Y→3    断言 3=4 → 失败 ✗
\`\`\`

\`\`\`text
本周练习正确率（满分 10）
单赋值存储 │██████████████████░░ 9
合一       │██████████████░░░░░░ 7
数据流变量 │████████░░░░░░░░░░░░ 4
可变单元   │████░░░░░░░░░░░░░░░░ 2
\`\`\`

\`\`\`
复习量  ⣀⣠⣤⣶⣾⣷⣶⣤⣀⣀⣠⣴⣾⣿⣷⣤
记忆率  ▂▃▅▆▇█▇▆▅▅▆▇██▇▆
\`\`\`

\`\`\`plain
╔══════════════╦════════════════════╗
║ 情形         ║ 结果               ║
╠══════════════╬════════════════════╣
║ X 未绑定     ║ 等待（数据流）     ║
║ X 已绑定为 3 ║ X=3 成功，X=4 失败 ║
╚══════════════╩════════════════════╝
\`\`\`

\`\`\`
╭─ 声明式模型
│  ├─ 单赋值存储
│  │  └─ 合一 ◆ 本周重点
│  └─ 数据流变量
╰─ 有状态模型
   └─ 可变单元 ○ 下周
\`\`\`

> [!note] 提示
> 先判断二次项系数的符号，再画图。

> [!warning] 注意
> 不要混淆顶点式与一般式。
`;

/**
 * The exercise sample is kept separate from {@link SAMPLE_MARKDOWN} because the
 * question callout routes to the Exercise slot, not to generic content.
 */
export const SAMPLE_QUESTION = `> [!question] 检验题：判断开口方向
> 若先执行 $X=Y$，再执行 $Y=3$，最后执行 $X=4$，会发生什么？为什么？`;

export const SAMPLE_MODELS: ModelInfo[] = [
  { provider: "anthropic", id: "claude", name: "Claude" },
  { provider: "openai", id: "gpt", name: "GPT" },
];

export const SAMPLE_TOOL_RUNNING: ToolCallView = {
  toolCallId: "gallery-running",
  toolName: "read_file",
  argsSummary: "{ path: 'wiki/courses/mech.md' }",
  status: "running",
};

export const SAMPLE_TOOL_SUCCESS: ToolCallView = {
  toolCallId: "gallery-success",
  toolName: "read_file",
  argsSummary: "{ path: 'wiki/courses/mech.md' }",
  status: "success",
  resultText: "# 机械可解释性课程\n\n本周活动：…",
};

export const SAMPLE_TOOL_ERROR: ToolCallView = {
  toolCallId: "gallery-error",
  toolName: "read_file",
  argsSummary: "{ path: 'missing.md' }",
  status: "error",
  resultText: "ENOENT: no such file or directory",
};

export const SAMPLE_COURSE_INTRO: CourseIntro = {
  title: "CTM 7 周学习计划",
  lastDate: "2026-11-03",
  lastDone: "读 1.2 合一",
  next: "2.1 数据流变量",
  week: { done: 3, total: 5 },
};

export const SAMPLE_COURSE_INTRO_EMPTY: CourseIntro = {
  title: "新课程",
  lastDate: null,
  lastDone: null,
  next: null,
  week: { done: 0, total: 0 },
};

export const SAMPLE_USER_MESSAGE: ChatMessage = {
  id: "gallery-user",
  role: "user",
  markdown: "请解释一下二次函数的图像特征。",
  streaming: false,
  toolCalls: [],
};

/** A message the interface sent for the user: folds into a one-line action label. */
export const SAMPLE_ACTION_MESSAGE: ChatMessage = {
  id: "gallery-action",
  role: "user",
  markdown:
    "开始今天的 离散数学（Epp, 5th ed），下次起点：§2.1（课程文件：wiki/courses/epp.md，下次起点以此为准，不必先列目录或读看板）\n⟦xuegen:open|epp|离散数学（Epp, 5th ed）⟧",
  streaming: false,
  toolCalls: [],
};

export const SAMPLE_ASSISTANT_MESSAGE: ChatMessage = {
  id: "gallery-assistant",
  role: "assistant",
  markdown: SAMPLE_MARKDOWN,
  streaming: false,
  toolCalls: [],
};

export const SAMPLE_ERROR_MESSAGE: ChatMessage = {
  id: "gallery-error-message",
  role: "assistant",
  markdown: "部分内容生成失败。",
  streaming: false,
  toolCalls: [],
  errorMessage: "连接中断：模型返回错误。",
};

export const SAMPLE_STREAMING_MESSAGE: ChatMessage = {
  id: "gallery-streaming",
  role: "assistant",
  markdown: "正在思考，",
  streaming: true,
  toolCalls: [],
};

const LONG_ANSWER = "当 a>0 时抛物线开口朝上，a<0 时开口朝下。".repeat(5);
const LONG_FEEDBACK = "你看到了二次项系数决定开口方向，这一步是对的。".repeat(8);

function panelQuestion(overrides: Partial<QuestionState> & { index: number }): QuestionState {
  return {
    stem: `第 ${overrides.index} 题`,
    draft: "",
    status: "open",
    answer: null,
    feedback: null,
    hints: [],
    followups: [],
    pending: null,
    error: null,
    reported: false,
    ...overrides,
  };
}

export const SAMPLE_ANSWER_PANEL: AnswerPanelView = {
  round: 2,
  focus: 1,
  questions: [
    panelQuestion({
      index: 1,
      stem: "若先执行 X=Y，再执行 Y=3，最后执行 X=4，会发生什么？为什么？",
      status: "partial",
      answer: LONG_ANSWER,
      feedback: LONG_FEEDBACK,
      hints: ["先看每次赋值时变量是否已经绑定，例如 $X = Y$ 之后 $X$ 指向什么。"],
    }),
    panelQuestion({ index: 2, stem: "抛物线 $y = ax^2$ 的开口方向由哪个系数决定？" }),
  ],
  onClose: () => undefined,
  onDraft: () => undefined,
  onFocus: () => undefined,
  onSubmit: () => undefined,
  onHint: () => undefined,
  onSkip: () => undefined,
  onFollowup: () => undefined,
};
