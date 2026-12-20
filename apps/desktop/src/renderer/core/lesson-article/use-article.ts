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
  const [sentAt, setSentAt] = useState<number | null>(null);
  const ask = useContext(AskContext);
  const sessionKey = messages[0]?.id ?? null;
  const [lastSessionKey, setLastSessionKey] = useState<string | null>(sessionKey);
  const switched = lastSessionKey !== sessionKey;

  const view = cards.length === 0 ? null : articleView(cards, currentN);
  const currentCardN = view?.current?.card.n ?? null;

  if (switched) {
    setLastSessionKey(sessionKey);
    setCurrentN(cards.length > 0 ? (cards[cards.length - 1]?.card.n ?? null) : null);
    setPending(false);
    setSentAt(null);
  }

  if (!switched && cards.length > 0 && currentN === null) {
    setCurrentN(cards[cards.length - 1]?.card.n ?? null);
  }

  if (!switched && pending && currentCardN !== null) {
    const nextEntry = cards.find((entry) => entry.card.n > currentCardN);
    if (nextEntry !== undefined) {
      setCurrentN(nextEntry.card.n);
      setPending(false);
      setSentAt(null);
    } else if (sentAt !== null) {
      const last = messages[messages.length - 1];
      if (messages.length > sentAt + 1 && last?.role === "assistant" && !last.streaming) {
        setPending(false);
        setSentAt(null);
      }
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
    setSentAt(messages.length);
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
