import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";

export interface ArticleCard {
  toolCallId: string;
  messageId: string;
  status: ToolCallView["status"];
  card: LessonCardView;
}

export interface ArticleRows {
  rows: ArticleCard[];
  hidden: number;
}

export interface ArticleView {
  cards: ArticleCard[];
  current: ArticleCard | null;
  read: ArticleRows;
  ahead: number;
  canNext: boolean;
}

export function articleCards(messages: readonly ChatMessage[]): ArticleCard[] {
  const byN = new Map<number, ArticleCard>();
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const toolCall of message.toolCalls) {
      if (toolCall.toolName !== "lesson_card") continue;
      if (toolCall.card === undefined) continue;
      if (toolCall.status === "error") continue;
      byN.set(toolCall.card.n, {
        toolCallId: toolCall.toolCallId,
        messageId: message.id,
        status: toolCall.status,
        card: toolCall.card,
      });
    }
  }
  return [...byN.values()].sort((a, b) => a.card.n - b.card.n);
}

export function hasArticle(messages: readonly ChatMessage[]): boolean {
  return articleCards(messages).length > 0;
}

export function articleView(
  cards: readonly ArticleCard[],
  currentN: number | null,
  maxRows = 3,
): ArticleView {
  if (cards.length === 0) {
    return { cards: [], current: null, read: { rows: [], hidden: 0 }, ahead: 0, canNext: false };
  }
  const sorted = [...cards].sort((a, b) => a.card.n - b.card.n);
  let index: number;
  if (currentN === null) {
    index = sorted.length - 1;
  } else {
    index = -1;
    for (let i = 0; i < sorted.length; i += 1) {
      const entry = sorted[i];
      if (entry !== undefined && entry.card.n <= currentN) index = i;
    }
    if (index === -1) index = 0;
  }
  const current = sorted[index] ?? null;
  const before = index === -1 ? [] : sorted.slice(0, index);
  const limit = Math.max(0, maxRows);
  const rows = limit === 0 ? [] : before.slice(-limit);
  const hidden = before.length - rows.length;
  const ahead = sorted.length - index - 1;
  return {
    cards: sorted,
    current,
    read: { rows, hidden },
    ahead,
    canNext: ahead > 0,
  };
}

export function nextCardN(view: ArticleView): number | null {
  if (view.current === null) return null;
  const index = view.cards.findIndex((entry) => entry.card.n === view.current?.card.n);
  if (index === -1) return null;
  return view.cards[index + 1]?.card.n ?? null;
}
