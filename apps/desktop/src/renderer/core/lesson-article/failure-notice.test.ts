import { describe, expect, it } from "vitest";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { withActionMarker } from "../chat/action-marker.js";
import { canvasFailureOf, truncateQuestion } from "./failure-notice.js";
import type { ArticleLayout } from "./layout.js";

function card(): ChatMessage {
  const view: LessonCardView = { n: 1, title: "第 1 张", covers: [], paragraphs: ["正文"], terms: [] };
  const call: ToolCallView = { toolCallId: "t1", toolName: "lesson_card", argsSummary: "", status: "success", card: view };
  return { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: [call] };
}

function user(markdown: string, id = "u1"): ChatMessage {
  return { id, role: "user", markdown, streaming: false, toolCalls: [] };
}

function failed(over: Partial<ChatMessage> = {}): ChatMessage {
  return { id: "a9", role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage: "fetch failed", ...over };
}

function layoutOf(failure: ChatMessage, notes: ArticleLayout["notes"] = []): ArticleLayout {
  return { opening: [], notes, failure, ending: null };
}

describe("truncateQuestion", () => {
  it("超过 24 个字就截断加省略号，24 个字以内原样", () => {
    const short = "一二三四五六七八九十一二三四五六七八九十一二三四";
    expect(truncateQuestion(short)).toBe(short);
    const long = `${short}五`;
    const cut = truncateQuestion(long);
    expect(cut.endsWith("…")).toBe(true);
    expect([...cut]).toHaveLength(24);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
  });

  it("含表情的提问不截出半个字符", () => {
    const emoji = "😀".repeat(30);
    const cut = truncateQuestion(emoji);
    expect(cut.endsWith("…")).toBe(true);
    expect([...cut].every((char) => char === "😀" || char === "…")).toBe(true);
    const family = "👨‍👩‍👧".repeat(30);
    const familyCut = truncateQuestion(family);
    expect(familyCut).toBe(`${"👨‍👩‍👧".repeat(23)}…`);
  });
});

describe("canvasFailureOf", () => {
  it("没有 failure 时为 null", () => {
    expect(canvasFailureOf([card()], layoutOf(null as unknown as ChatMessage))).toBeNull();
    expect(canvasFailureOf([card()], { opening: [], notes: [], failure: null, ending: null })).toBeNull();
  });

  it("用户提问失败带提问原文，部分回答不重复时作为详情前缀", () => {
    const failure = failed({ markdown: "写了一半" });
    const messages = [card(), user("为什么要分层？"), failure];
    const info = canvasFailureOf(messages, layoutOf(failure));
    expect(info?.subject).toEqual({ kind: "question", text: "为什么要分层？" });
    expect(info?.partial).toBe("写了一半");
  });

  it("部分回答已经在提问卡里时不再作为详情前缀", () => {
    const failure = failed({ markdown: "写了一半" });
    const messages = [card(), user("为什么要分层？"), failure];
    const layout = layoutOf(failure, [
      { key: "u1", cardN: 1, question: "为什么要分层？", answer: "写了一半", streaming: false },
    ]);
    expect(canvasFailureOf(messages, layout)?.partial).toBeNull();
  });

  it("讲下一张失败识别为 next", () => {
    const failure = failed();
    const info = canvasFailureOf([card(), user("下一张"), failure], layoutOf(failure));
    expect(info?.subject).toEqual({ kind: "next" });
  });

  it("带动作标记的代发消息失败识别为 action", () => {
    const failure = failed();
    const info = canvasFailureOf(
      [card(), user(withActionMarker("收课", "close")), failure],
      layoutOf(failure),
    );
    expect(info?.subject).toEqual({ kind: "action" });
  });

  it("讲下一张带小题结果标记仍识别为 next", () => {
    const failure = failed();
    const markdown = withActionMarker("答对 1 题\n\n下一张", "answers", { slug: null, title: "学习卡小题" });
    const info = canvasFailureOf([card(), user(markdown), failure], layoutOf(failure));
    expect(info?.subject).toEqual({ kind: "next" });
  });
});
