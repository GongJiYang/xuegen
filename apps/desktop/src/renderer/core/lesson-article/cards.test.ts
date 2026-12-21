import { describe, expect, it } from "vitest";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { articleCards, articleView, hasArticle, nextCardN } from "./cards.js";

function card(n: number, title = `卡 ${n}`): LessonCardView {
  return { n, title, covers: [], paragraphs: ["…"], terms: [] };
}

function call(
  toolCallId: string,
  overrides: Partial<ToolCallView> = {},
): ToolCallView {
  return {
    toolCallId,
    toolName: "lesson_card",
    argsSummary: "",
    status: "success",
    ...overrides,
  };
}

function message(
  id: string,
  role: ChatMessage["role"],
  toolCalls: ToolCallView[],
): ChatMessage {
  return { id, role, markdown: "", streaming: false, toolCalls };
}

describe("articleCards — 从消息里取学习卡", () => {
  it("没有卡时返回空数组", () => {
    expect(articleCards([])).toEqual([]);
    expect(articleCards([message("a", "assistant", [call("t1", { card: undefined })])])).toEqual([]);
    expect(hasArticle([])).toBe(false);
  });

  it("卡分散在多条消息里，按 n 升序", () => {
    const messages = [
      message("u1", "user", []),
      message("a1", "assistant", [call("t1", { card: card(2) }), call("t2", { card: card(1) })]),
      message("a2", "assistant", [call("t3", { card: card(3) })]),
    ];
    const cards = articleCards(messages);
    expect(cards.map((entry) => entry.card.n)).toEqual([1, 2, 3]);
    expect(cards.map((entry) => entry.toolCallId)).toEqual(["t2", "t1", "t3"]);
    expect(cards.map((entry) => entry.messageId)).toEqual(["a1", "a1", "a2"]);
    expect(cards.map((entry) => entry.status)).toEqual(["success", "success", "success"]);
    expect(hasArticle(messages)).toBe(true);
  });

  it("同一个 n 出现多次时后出现的替换先出现的", () => {
    const messages = [
      message("a1", "assistant", [call("t1", { card: card(1, "旧标题") })]),
      message("a2", "assistant", [call("t2", { card: card(1, "新标题") })]),
    ];
    const cards = articleCards(messages);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.card.title).toBe("新标题");
    expect(cards[0]?.toolCallId).toBe("t2");
    expect(cards[0]?.messageId).toBe("a2");
  });

  it("status 为 error 的卡不要", () => {
    const messages = [
      message("a1", "assistant", [call("t1", { card: card(1), status: "error" })]),
    ];
    expect(articleCards(messages)).toEqual([]);
    expect(hasArticle(messages)).toBe(false);
  });

  it("toolName 不是 lesson_card 的不要", () => {
    const messages = [
      message("a1", "assistant", [call("t1", { card: card(1), toolName: "course_close" })]),
    ];
    expect(articleCards(messages)).toEqual([]);
  });

  it("不看 user 消息里的 toolCalls", () => {
    const messages = [message("u1", "user", [call("t1", { card: card(1) })])];
    expect(articleCards(messages)).toEqual([]);
    expect(hasArticle(messages)).toBe(false);
  });
});

describe("articleView — 当前卡与读过的卡", () => {
  function cardsOf(...ns: number[]) {
    return articleCards([
      message("a1", "assistant", ns.map((n, i) => call(`t${i}`, { card: card(n) }))),
    ]);
  }

  it("没有卡时返回空视图", () => {
    expect(articleView([], null)).toEqual({
      cards: [],
      current: null,
      read: { rows: [], hidden: 0 },
      ahead: 0,
      canNext: false,
    });
    expect(nextCardN(articleView([], null))).toBeNull();
  });

  it("currentN 为 null 时当前卡是 n 最大的那张", () => {
    const cards = cardsOf(1, 2, 3);
    const view = articleView(cards, null);
    expect(view.current?.card.n).toBe(3);
    expect(view.read.rows.map((entry) => entry.card.n)).toEqual([1, 2]);
    expect(view.read.hidden).toBe(0);
    expect(view.ahead).toBe(0);
    expect(view.canNext).toBe(false);
    expect(nextCardN(view)).toBeNull();
  });

  it("currentN 等于某张时当前卡就是那张", () => {
    const view = articleView(cardsOf(1, 2, 3), 2);
    expect(view.current?.card.n).toBe(2);
    expect(view.read.rows.map((entry) => entry.card.n)).toEqual([1]);
    expect(view.ahead).toBe(1);
    expect(view.canNext).toBe(true);
    expect(nextCardN(view)).toBe(3);
  });

  it("currentN 介于两张之间时取 n <= currentN 里最大的那张", () => {
    const view = articleView(cardsOf(1, 2, 3), 2.5);
    expect(view.current?.card.n).toBe(2);
    expect(view.ahead).toBe(1);
    expect(nextCardN(view)).toBe(3);
  });

  it("currentN 比最小的还小时当前卡是 n 最小的那张", () => {
    const view = articleView(cardsOf(2, 3), 1);
    expect(view.current?.card.n).toBe(2);
    expect(view.read.rows).toEqual([]);
    expect(view.read.hidden).toBe(0);
    expect(view.ahead).toBe(1);
    expect(view.canNext).toBe(true);
    expect(nextCardN(view)).toBe(3);
  });

  it("读过 5 张时 rows 只留最后 3 张、hidden 为 2", () => {
    const view = articleView(cardsOf(1, 2, 3, 4, 5, 6), 6);
    expect(view.read.rows.map((entry) => entry.card.n)).toEqual([3, 4, 5]);
    expect(view.read.hidden).toBe(2);
    expect(view.ahead).toBe(0);
    expect(view.canNext).toBe(false);
    expect(nextCardN(view)).toBeNull();
  });

  it("maxRows 可覆盖默认值", () => {
    const view = articleView(cardsOf(1, 2, 3, 4), 4, 1);
    expect(view.read.rows.map((entry) => entry.card.n)).toEqual([3]);
    expect(view.read.hidden).toBe(2);
  });

  it("ahead 计数当前卡后面的所有卡", () => {
    const view = articleView(cardsOf(1, 2, 3, 4), 1);
    expect(view.ahead).toBe(3);
    expect(view.canNext).toBe(true);
    expect(nextCardN(view)).toBe(2);
  });
});
