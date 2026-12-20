import { describe, expect, it } from "vitest";
import type { LessonCardView } from "@shared/lesson-card.js";
import { articleView, type ArticleCard } from "./cards.js";
import { articleProgress } from "./progress.js";

function card(n: number, total?: number): LessonCardView {
  return {
    n,
    title: `卡 ${n}`,
    covers: [],
    paragraphs: ["…"],
    terms: [],
    ...(total !== undefined ? { total } : {}),
  };
}

function entries(...cards: LessonCardView[]): ArticleCard[] {
  return cards.map((entry) => ({
    toolCallId: `t${entry.n}`,
    messageId: "a1",
    status: "success",
    card: entry,
  }));
}

describe("articleProgress — 顶栏进度", () => {
  it("当前卡为 null 时返回 null", () => {
    expect(articleProgress(articleView([], null))).toBeNull();
    expect(articleProgress({ ...articleView([], null), current: null })).toBeNull();
  });

  it("没有 total 时总张数取最大 card.n", () => {
    const view = articleView(entries(card(1), card(2), card(4)), 2);
    expect(articleProgress(view)).toEqual({
      n: 2,
      total: 4,
      dots: [
        { n: 1, state: "read" },
        { n: 2, state: "current" },
        { n: 3, state: "todo" },
        { n: 4, state: "ready" },
      ],
    });
  });

  it("有 total 时取所有卡里最大的 total，并与最大 card.n 取大", () => {
    const view = articleView(entries(card(1, 5), card(2, 7), card(4, 6)), 2);
    expect(articleProgress(view)).toEqual({
      n: 2,
      total: 7,
      dots: [
        { n: 1, state: "read" },
        { n: 2, state: "current" },
        { n: 3, state: "todo" },
        { n: 4, state: "ready" },
        { n: 5, state: "todo" },
        { n: 6, state: "todo" },
        { n: 7, state: "todo" },
      ],
    });
    const biggerCard = articleView(entries(card(1, 3), card(4, 3)), 1);
    expect(articleProgress(biggerCard)?.total).toBe(4);
  });

  it("没交的卡就算 n 小于当前也是 todo，已交且大于当前是 ready", () => {
    const view = articleView(entries(card(1), card(3), card(5)), 3);
    expect(articleProgress(view)?.dots).toEqual([
      { n: 1, state: "read" },
      { n: 2, state: "todo" },
      { n: 3, state: "current" },
      { n: 4, state: "todo" },
      { n: 5, state: "ready" },
    ]);
  });

  it("当前卡始终是 current", () => {
    const view = articleView(entries(card(1, 2), card(2, 2)), 1);
    expect(articleProgress(view)).toEqual({
      n: 1,
      total: 2,
      dots: [
        { n: 1, state: "current" },
        { n: 2, state: "ready" },
      ],
    });
  });
});
