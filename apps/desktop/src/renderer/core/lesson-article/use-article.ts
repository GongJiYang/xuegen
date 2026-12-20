import { useContext, useMemo, useState } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import { AskContext } from "../chat/ask-context.js";
import { articleCards, articleView, nextCardN, type ArticleView } from "./cards.js";
import { articleStrings } from "./strings.js";

export interface ArticleState {
  view: ArticleView | null;
  writing: boolean;
  next(): void;
  show(n: number): void;
}

export function useArticle(messages: readonly ChatMessage[]): ArticleState {
  const cards = useMemo(() => articleCards(messages), [messages]);
  const [currentN, setCurrentN] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const ask = useContext(AskContext);

  const view = cards.length === 0 ? null : articleView(cards, currentN);
  const currentCardN = view?.current?.card.n ?? null;

  if (cards.length > 0 && currentN === null) {
    setCurrentN(cards[cards.length - 1]?.card.n ?? null);
  }

  if (pending && currentCardN !== null) {
    const next = cards.find((entry) => entry.card.n > currentCardN);
    if (next !== undefined) {
      setCurrentN(next.card.n);
      setPending(false);
    }
  }

  const next = (): void => {
    if (view === null) return;
    const target = nextCardN(view);
    if (target !== null) {
      setCurrentN(target);
      return;
    }
    if (pending) return;
    if (ask === null) return;
    setPending(true);
    ask.send(articleStrings.nextPrompt);
  };

  const show = (n: number): void => {
    if (!cards.some((entry) => entry.card.n === n)) return;
    setCurrentN(n);
  };

  return {
    view,
    writing: view !== null && pending,
    next,
    show,
  };
}
