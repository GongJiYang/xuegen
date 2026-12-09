/**
 * `lecture-raw`（#414 1/4）：把一节课的对话整理成原文 Markdown 是纯函数，不调模型。
 * 这里锁住格式：frontmatter、角色小标题、动作标记清除、空消息跳过、相邻同角色合并。
 */

import { describe, expect, it } from "vitest";
import type { ChatMessage } from "../shared/protocol.js";
import { lectureRawMarkdown } from "./lecture-raw.js";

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
