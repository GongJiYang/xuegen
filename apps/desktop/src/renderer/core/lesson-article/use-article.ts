import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import { withActionMarker } from "../chat/action-marker.js";
import { AskContext } from "../chat/ask-context.js";
import { waitingAsk } from "../chat/ask.js";
import { articleCards, articleView, nextCardN, type ArticleView } from "./cards.js";
import { articleLayout, type ArticleLayout } from "./layout.js";
import { articleStrings } from "./strings.js";
import { useCardChecks, type CardChecks } from "./use-card-checks.js";
import { useLessonAsks, type LessonAsks } from "./use-lesson-asks.js";
import { useReviews, type Reviews } from "./use-reviews.js";
import { useStack, type StackState } from "./use-stack.js";

export interface ArticleState {
  view: ArticleView | null;
  layout: ArticleLayout;
  writing: boolean;
  checks: CardChecks;
  asks: LessonAsks;
  reviews: Reviews;
  stack: StackState;
  readAt: ReadonlyMap<string, number>;
  focusN: number | null;
  next(): void;
  show(n: number): void;
  focus(n: number): void;
}

export type NodeArticle = Pick<ArticleState, "checks" | "asks" | "reviews" | "stack">;

function firstCardIndex(messages: readonly ChatMessage[]): number {
  return messages.findIndex(
    (message) =>
      message.role === "assistant" &&
      message.toolCalls.some((call) => call.toolName === "lesson_card" && call.card !== undefined),
  );
}

function nextMessage(checks: CardChecks): string {
  const report = checks.takeReport();
  if (report === null) return articleStrings.nextPrompt;
  return withActionMarker(`${report}\n\n${articleStrings.nextPrompt}`, "answers", {
    slug: null,
    title: articleStrings.reportLabel,
  });
}

/* eslint-disable react-hooks/refs */
export function useArticle(
  messages: readonly ChatMessage[],
  options?: { prefetch?: boolean; review?: boolean },
): ArticleState {
  const cards = useMemo(() => articleCards(messages), [messages]);
  const [currentN, setCurrentN] = useState<number | null>(null);
  const [focusN, setFocusN] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [wantNext, setWantNext] = useState(false);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [prefetched, setPrefetched] = useState<number[]>([]);
  const [autoSendN, setAutoSendN] = useState<number | null>(null);
  const sentKey = useRef<string | null>(null);
  const readAt = useRef(new Map<string, number>());
  const skippedReadAt = useRef(new Set<string>());
  const ask = useContext(AskContext);
  const sessionKey = messages[0]?.id ?? null;
  const sessionId = ask?.sessionId ?? null;
  const checks = useCardChecks(sessionKey);
  const asks = useLessonAsks(sessionKey, sessionId);
  const reviews = useReviews(cards, sessionKey, sessionId, options?.review !== false);
  const stack = useStack(sessionKey);
  const [lastSessionKey, setLastSessionKey] = useState<string | null>(sessionKey);
  const switched = lastSessionKey !== sessionKey;

  const view = useMemo(
    () => (cards.length === 0 ? null : articleView(cards, currentN)),
    [cards, currentN],
  );
  const currentCardN = view?.current?.card.n ?? null;
  const lastMessage = messages[messages.length - 1];

  if (switched) {
    readAt.current.clear();
    skippedReadAt.current.clear();
    for (const message of messages) {
      if (message.role === "user") skippedReadAt.current.add(message.id);
    }
    setLastSessionKey(sessionKey);
    setCurrentN(cards.length > 0 ? (cards[cards.length - 1]?.card.n ?? null) : null);
    setFocusN(null);
    setPending(false);
    setWantNext(false);
    setSentAt(null);
    setPrefetched([]);
    setAutoSendN(null);
  }

  if (!switched && cards.length > 0 && currentN === null) {
    setCurrentN(cards[cards.length - 1]?.card.n ?? null);
  }

  const firstCard = firstCardIndex(messages);
  if (!switched && currentCardN !== null && firstCard !== -1) {
    for (let index = firstCard + 1; index < messages.length; index += 1) {
      const message = messages[index];
      if (message?.role !== "user") continue;
      if (readAt.current.has(message.id) || skippedReadAt.current.has(message.id)) continue;
      readAt.current.set(message.id, focusN ?? currentCardN);
    }
  }

  if (!switched && pending && currentCardN !== null) {
    const nextEntry = cards.find((entry) => entry.card.n > currentCardN);
    if (nextEntry !== undefined) {
      if (wantNext) {
        setCurrentN(nextEntry.card.n);
        setFocusN(null);
        setWantNext(false);
      }
      setPending(false);
      setSentAt(null);
      setAutoSendN(null);
    } else if (sentAt !== null) {
      if (messages.length > sentAt + 1 && lastMessage?.role === "assistant" && !lastMessage.streaming) {
        setPending(false);
        setWantNext(false);
        setSentAt(null);
        setAutoSendN(null);
      }
    }
  }

  const readAtMap = readAt.current;
  const layout = useMemo(
    () => articleLayout(messages, articleStrings.nextPrompt, readAtMap),
    [messages, readAtMap],
  );

  const busy = ask?.streaming === true;
  const asking = waitingAsk(messages) !== null || (busy && layout.ending !== null);
  const prefetch = options?.prefetch !== false;
  const canPrefetch =
    prefetch &&
    !asking &&
    !busy &&
    layout.ending === null &&
    !switched &&
    view !== null &&
    ask !== null &&
    view.ahead === 0 &&
    !pending &&
    lastMessage?.streaming !== true &&
    currentCardN !== null &&
    !prefetched.includes(currentCardN);
  if (canPrefetch) {
    setPending(true);
    setSentAt(messages.length);
    setPrefetched((previous) =>
      previous.includes(currentCardN) ? previous : [...previous, currentCardN],
    );
    setAutoSendN(currentCardN);
  }

  const requestKey = autoSendN === null ? null : `${sessionKey ?? ""}:${autoSendN}`;
  useEffect(() => {
    if (requestKey === null || ask === null) return;
    if (sentKey.current === requestKey) return;
    sentKey.current = requestKey;
    ask.send(nextMessage(checks));
  }, [ask, checks, requestKey]);

  const next = useCallback((): void => {
    if (view === null) return;
    const target = nextCardN(view);
    if (target !== null) {
      setCurrentN(target);
      setFocusN(null);
      setWantNext(false);
      return;
    }
    if (ask === null || asking) return;
    if (pending) {
      setWantNext(true);
      return;
    }
    setPending(true);
    setWantNext(true);
    setSentAt(messages.length);
    setAutoSendN(null);
    ask.send(nextMessage(checks));
  }, [ask, asking, checks, messages.length, pending, view]);

  const show = useCallback(
    (n: number): void => {
      if (!cards.some((entry) => entry.card.n === n)) return;
      setCurrentN(n);
    },
    [cards],
  );

  const focus = useCallback(
    (n: number): void => {
      if (!cards.some((entry) => entry.card.n === n)) return;
      setFocusN(n);
    },
    [cards],
  );

  return {
    view,
    layout,
    writing: view !== null && wantNext,
    checks,
    asks,
    reviews,
    stack,
    readAt: readAt.current,
    focusN,
    next,
    show,
    focus,
  };
}
/* eslint-enable react-hooks/refs */
