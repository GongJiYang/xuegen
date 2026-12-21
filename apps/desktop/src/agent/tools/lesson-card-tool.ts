import type { AgentToolResult, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import { cardFromArgs } from "../../shared/lesson-card.js";

export function createLessonCardExtension(): ExtensionFactory {
  return async (pi) => {
    const { Type } = await import("typebox");
    pi.registerTool({
      name: "lesson_card",
      label: "学习卡",
      description:
        "文章式上课时交出一张学习卡：一张卡讲讲课清单里一个知识块，按清单顺序。只有开课消息里写明「文章式」时才用，否则照常在回复里讲。正文分段写（每段一个完整意思，可用 $…$ 公式）；pages 写书内页码；covers 写这张卡覆盖的讲课清单条目原文；check 写一道只考这张卡讲过内容的小题；terms 写这张卡出现的术语。total 写今天按讲课清单计划的总张数。",
      parameters: Type.Object({
        n: Type.Integer({ description: "第几张，1–60" }),
        total: Type.Optional(
          Type.Integer({ description: "今天计划一共几张卡（每张都写同一个数），1–60（可选）" }),
        ),
        title: Type.String({ description: "这张卡的标题，≤ 60 字" }),
        section: Type.Optional(Type.String({ description: "章节号，如「§5.1」，≤ 20 字（可选）" })),
        pages: Type.Optional(
          Type.Object({
            from: Type.Integer({ description: "起始书内页码，正整数" }),
            to: Type.Integer({ description: "结束书内页码，正整数" }),
          }),
        ),
        covers: Type.Array(Type.String({ description: "这张卡覆盖的讲课清单条目原文，每条 ≤ 80 字" })),
        paragraphs: Type.Array(Type.String({ description: "正文段落（Markdown，可用 $…$ 公式），每段 ≤ 600 字" }), {
          minItems: 1,
        }),
        check: Type.Optional(Type.String({ description: "一道只考这张卡讲过内容的小题，≤ 200 字（可选）" })),
        terms: Type.Array(Type.String({ description: "这张卡出现的术语，每个 ≤ 30 字" })),
      }),
      async execute(_toolCallId, params): Promise<AgentToolResult<undefined>> {
        const card = cardFromArgs(params);
        if (card === null) {
          throw new Error("lesson_card 要 n（1–60）、title 和至少一段正文 paragraphs。");
        }
        return {
          content: [{ type: "text", text: `第 ${card.n} 张学习卡已交给界面。` }],
          details: undefined,
        };
      },
    });
  };
}
