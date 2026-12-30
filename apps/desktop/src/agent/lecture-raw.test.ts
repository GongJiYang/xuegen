/**
 * `lecture-raw`（#414 1/4）：把一节课的对话整理成原文 Markdown 是纯函数，不调模型。
 * 这里锁住格式：frontmatter、角色小标题、动作标记清除、空消息跳过、相邻同角色合并。
 */

import { describe, expect, it } from "vitest";
import type { LessonCardView } from "../shared/lesson-card.js";
import type { ChatMessage } from "../shared/protocol.js";
import { cardMarkdown, cardPromptMarkdown, lectureRawMarkdown } from "./lecture-raw.js";

const SLUG = "discrete-math-epp";
const DATE = "2026-12-09";
const SESSION = "0123456789abcdef";

let counter = 0;
function message(role: ChatMessage["role"], markdown: string): ChatMessage {
  counter += 1;
  return { id: `m${counter}`, role, markdown, streaming: false, toolCalls: [] };
}

function render(messages: ChatMessage[]): string {
  return lectureRawMarkdown({ messages, slug: SLUG, date: DATE, sessionId: SESSION });
}

describe("lectureRawMarkdown — 一段上课原文", () => {
  it("按对话顺序写「你」和「学根」，两轮对答各有小标题", () => {
    const output = render([
      message("user", "老师，为什么 3 是素数？"),
      message("assistant", "3 只能被 1 和它自己整除，所以是素数。"),
      message("user", "那 1 呢？"),
      message("assistant", "1 只有 1 个公约数，不算素数。"),
    ]);
    expect(output).toBe(
      [
        "---",
        "kind: lecture-raw",
        `course: ${SLUG}`,
        `date: ${DATE}`,
        `session: ${SESSION}`,
        "---",
        "",
        `# ${SLUG} · ${DATE} 上课原文`,
        "",
        "## 你",
        "",
        "老师，为什么 3 是素数？",
        "",
        "## 学根",
        "",
        "3 只能被 1 和它自己整除，所以是素数。",
        "",
        "## 你",
        "",
        "那 1 呢？",
        "",
        "## 学根",
        "",
        "1 只有 1 个公约数，不算素数。",
        "",
      ].join("\n"),
    );
  });

  it("去掉 ⟦xuegen:…⟧ 动作标记", () => {
    const output = render([
      message("user", "今天学到这里 ⟦xuegen:close⟧"),
      message("assistant", "好，开始收课 ⟦xuegen:close⟧。"),
    ]);
    expect(output).toContain("## 你\n\n今天学到这里\n");
    expect(output).toContain("## 学根\n\n好，开始收课 。");
    expect(output).not.toContain("⟦xuegen:");
  });

  it("只有工具调用、没有文字的消息（空 markdown）不写小标题", () => {
    const output = render([
      message("user", "帮我看下课表"),
      message("assistant", ""),
      message("assistant", "课表在这里。"),
    ]);
    // 空回答被跳过，剩下两条不同角色各一段。
    expect(output).toContain("## 你\n\n帮我看下课表\n");
    expect(output).toContain("## 学根\n\n课表在这里。");
    expect(output.match(/## 学根/g)).toHaveLength(1);
  });

  it("相邻同角色合在同一个小标题下，中间空一行", () => {
    const output = render([
      message("user", "第一句"),
      message("user", "第二句"),
      message("assistant", "回答"),
    ]);
    expect(output).toContain("## 你\n\n第一句\n\n第二句\n");
    expect(output.match(/## 你/g)).toHaveLength(1);
  });

  it("去掉开课消息末尾的内部路径提示（课程文件 / 库根）", () => {
    const output = render([
      message(
        "user",
        "开始 D5 逻辑等价（课程文件：/Users/me/学根/wiki/courses/discrete-math-epp.md；库根：/Users/me/学根。下次起点以此为准，不必先找库、列目录或读看板）",
      ),
    ]);
    expect(output).toContain("## 你\n\n开始 D5 逻辑等价\n");
    expect(output).not.toContain("课程文件：");
    expect(output).not.toContain("/Users/me/学根");
  });

  it("frontmatter 四个字段齐全，末尾一个换行", () => {
    const output = render([message("user", "你好")]);
    expect(output.startsWith(`---\nkind: lecture-raw\ncourse: ${SLUG}\ndate: ${DATE}\nsession: ${SESSION}\n---\n`)).toBe(
      true,
    );
    expect(output.endsWith("\n")).toBe(true);
    expect(output.endsWith("\n\n")).toBe(false);
  });

  it("没有可用消息时仍写出 frontmatter 和标题", () => {
    const output = render([message("assistant", ""), message("user", " ⟦xuegen:close⟧ ")]);
    expect(output).toContain(`# ${SLUG} · ${DATE} 上课原文`);
    expect(output).not.toContain("## 你");
    expect(output).not.toContain("## 学根");
    expect(output.endsWith("\n")).toBe(true);
  });
});

describe("lectureRawMarkdown — 学习卡（#555 1/7）", () => {
  function card(overrides: Partial<LessonCardView> = {}): LessonCardView {
    return {
      n: 1,
      title: "函数的复合",
      covers: ["5.1 复合的定义"],
      paragraphs: ["第一段正文。", "第二段正文。"],
      terms: ["复合"],
      ...overrides,
    };
  }

  function cardMessage(markdown: string, cards: LessonCardView[]): ChatMessage {
    const base = message("assistant", markdown);
    return {
      ...base,
      toolCalls: cards.map((entry, index) => ({
        toolCallId: `call_${index}`,
        toolName: "lesson_card",
        argsSummary: "{}",
        status: "success" as const,
        card: entry,
      })),
    };
  }

  it("只有卡片、没有文字的 assistant 消息不再被跳过", () => {
    const output = render([
      message("user", "开始第 5 节"),
      cardMessage("", [card({ section: "§5.1", pages: { from: 12, to: 15 }, check: "求 $f(g(1))$。" })]),
    ]);
    expect(output).toContain(
      "## 学根\n\n### 第 1 张 · 函数的复合（§5.1 · 原书 pp.12–15）\n\n第一段正文。\n\n第二段正文。\n\n小题：求 $f(g(1))$。",
    );
    expect(output.match(/## 学根/g)).toHaveLength(1);
    expect(output.endsWith("小题：求 $f(g(1))$。\n")).toBe(true);
  });

  it("多张卡片按 toolCalls 顺序接在消息文字后面", () => {
    const output = render([
      message("user", "开始第 5 节"),
      cardMessage("先看两张卡。", [
        card({ n: 1, title: "第一张", paragraphs: ["甲"] }),
        card({ n: 2, title: "第二张", paragraphs: ["乙一", "乙二"] }),
      ]),
    ]);
    const body = output.slice(output.indexOf("## 学根"));
    expect(body).toBe(
      [
        "## 学根",
        "",
        "先看两张卡。",
        "",
        "### 第 1 张 · 第一张",
        "",
        "甲",
        "",
        "### 第 2 张 · 第二张",
        "",
        "乙一",
        "",
        "乙二",
        "",
      ].join("\n"),
    );
  });

  it("括号里缺的部分省掉，缺两样就整对括号不写", () => {
    const onlySection = render([cardMessage("", [card({ section: "§5.1" })])]);
    expect(onlySection).toContain("### 第 1 张 · 函数的复合（§5.1）\n");
    const onlyPages = render([cardMessage("", [card({ pages: { from: 3, to: 3 } })])]);
    expect(onlyPages).toContain("### 第 1 张 · 函数的复合（原书 pp.3–3）\n");
    const neither = render([cardMessage("", [card()])]);
    expect(neither).toContain("### 第 1 张 · 函数的复合\n\n第一段正文。");
    expect(neither).not.toContain("（）");
  });

  it("没有 check 就不写小题行", () => {
    const output = render([cardMessage("", [card()])]);
    expect(output).not.toContain("小题：");
    expect(output.endsWith("第二段正文。\n")).toBe(true);
  });

  it("没有卡片的会话输出和以前一字不差", () => {
    const output = render([
      message("user", "今天学集合"),
      {
        ...message("assistant", ""),
        toolCalls: [
          { toolCallId: "call_1", toolName: "bash", argsSummary: '{"command":"ls"}', status: "success" },
        ],
      },
      message("assistant", "集合是一些对象的整体。"),
    ]);
    expect(output).toBe(
      [
        "---",
        "kind: lecture-raw",
        `course: ${SLUG}`,
        `date: ${DATE}`,
        `session: ${SESSION}`,
        "---",
        "",
        `# ${SLUG} · ${DATE} 上课原文`,
        "",
        "## 你",
        "",
        "今天学集合",
        "",
        "## 学根",
        "",
        "集合是一些对象的整体。",
        "",
      ].join("\n"),
    );
  });
});

describe("lectureRawMarkdown — 学习卡审核（#555 2/7）", () => {
  function reviewed(review: LessonCardView["review"]): string {
    const base = message("assistant", "");
    return render([
      {
        ...base,
        toolCalls: [
          {
            toolCallId: "call_card",
            toolName: "lesson_card",
            argsSummary: "{}",
            status: "success",
            card: { n: 1, title: "乘积记号", covers: [], paragraphs: ["正文。"], terms: [], review },
          },
        ],
      },
    ]);
  }

  it("存疑卡片写出审核存疑和每一条问题", () => {
    const output = reviewed({
      verdict: "doubt",
      issues: [
        { claim: "上下限可以不同", book: "for every integer n ≥ m", fix: "同一组上下限 m、n" },
        { claim: "0! = 0", book: "0! = 1", fix: "0! = 1" },
      ],
      model: "haiku-test",
      same: false,
    });
    expect(output).toContain(
      [
        "正文。",
        "",
        "审核存疑：",
        "- 「上下限可以不同」原书：for every integer n ≥ m；建议：同一组上下限 m、n",
        "- 「0! = 0」原书：0! = 1；建议：0! = 1",
      ].join("\n"),
    );
  });

  it("已对照原书写出模型名", () => {
    const output = reviewed({ verdict: "ok", issues: [], model: "haiku-test", same: false });
    expect(output).toContain("正文。\n\n审核：已对照原书（haiku-test）");
  });

  it("没对照写出原因", () => {
    const output = reviewed({
      verdict: "unchecked",
      issues: [],
      reason: "卡片没有页码",
      model: "haiku-test",
      same: false,
    });
    expect(output).toContain("正文。\n\n审核：没对照（卡片没有页码）");
  });
});

describe("lectureRawMarkdown — 页边提问（#555 2b/7）", () => {
  function cardWith(overrides: Partial<LessonCardView> = {}): ChatMessage {
    const base = message("assistant", "");
    return {
      ...base,
      toolCalls: [
        {
          toolCallId: "call_card",
          toolName: "lesson_card",
          argsSummary: "{}",
          status: "success",
          card: {
            n: 1,
            title: "乘积记号",
            covers: [],
            paragraphs: ["正文。"],
            terms: [],
            ...overrides,
          },
        },
      ],
    };
  }

  it("有页边提问时写在审核行之后，答案换行变空格", () => {
    const output = render([
      cardWith({
        review: { verdict: "ok", issues: [], model: "haiku-test", same: false },
        notes: [
          {
            paragraph: 0,
            question: "为什么要分离最后一项？",
            answer: "第一行\n第二行",
            at: "2026-12-16T10:00:00.000Z",
          },
          {
            paragraph: 2,
            question: "追问",
            answer: "另一答",
            at: "2026-12-16T10:01:00.000Z",
          },
        ],
      }),
    ]);
    expect(output).toContain(
      [
        "审核：已对照原书（haiku-test）",
        "",
        "页边提问：",
        "- 第 1 段 · 问：为什么要分离最后一项？",
        "  答：第一行 第二行",
        "- 第 3 段 · 问：追问",
        "  答：另一答",
      ].join("\n"),
    );
  });

  it("没有审核行时页边提问接在正文之后", () => {
    const output = render([
      cardWith({
        notes: [
          {
            paragraph: 0,
            question: "问",
            answer: "答",
            at: "2026-12-16T10:00:00.000Z",
          },
        ],
      }),
    ]);
    expect(output).toContain("正文。\n\n页边提问：\n- 第 1 段 · 问：问\n  答：答");
  });

  it("notes 为空数组时输出不变", () => {
    const output = render([cardWith({ notes: [] })]);
    expect(output).toBe(render([cardWith()]));
    expect(output).not.toContain("页边提问");
  });
});

describe("cardPromptMarkdown — 给模型的卡片 Markdown（#555 r1）", () => {
  it("不带审核行和页边提问，保留标题、正文、小题", () => {
    const markdown = cardPromptMarkdown({
      n: 1,
      title: "乘积记号",
      section: "§5.1",
      pages: { from: 264, to: 265 },
      covers: ["5.1 乘积记号"],
      paragraphs: ["第一段正文。", "第二段正文。"],
      check: "为什么 0! = 1？",
      terms: ["乘积"],
      review: {
        verdict: "doubt",
        issues: [{ claim: "上下限可以不同", book: "for every integer n ≥ m", fix: "同一组上下限 m、n" }],
        model: "haiku-test",
        same: false,
      },
      notes: [
        { paragraph: 0, question: "旧问题一", answer: "旧回答一", at: "2026-12-16T10:00:00.000Z" },
        { paragraph: 1, question: "旧问题二", answer: "旧回答二", at: "2026-12-16T10:01:00.000Z" },
      ],
    });
    expect(markdown).not.toContain("审核");
    expect(markdown).not.toContain("页边提问");
    expect(markdown).toContain("### 第 1 张 · 乘积记号（§5.1 · 原书 pp.264–265）");
    expect(markdown).toContain("第一段正文。\n\n第二段正文。");
    expect(markdown).toContain("小题：为什么 0! = 1？");
  });
});

describe("cardMarkdown optional page label", () => {
  it("uses the passed label for canvas cards and keeps old lecture output unchanged without it", () => {
    const card: LessonCardView = {
      n: 1,
      title: "定义",
      covers: [],
      paragraphs: ["正文"],
      terms: [],
      pages: { from: 281, to: 282 },
    };
    expect(cardMarkdown(card)).toContain("原书 pp.281–282");
    expect(cardMarkdown(card, "原书 pp.258–259")).toContain("原书 pp.258–259");
    expect(cardMarkdown(card, "原书 pp.258–259")).not.toContain("281");
  });
});
