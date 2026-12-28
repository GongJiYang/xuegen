/* eslint-disable react-hooks/refs */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import { withActionMarker } from "../chat/action-marker.js";
import { AskContext, sessionKeyOf } from "../chat/ask-context.js";
import { waitingAsk } from "../chat/ask.js";
import { usePublishAskedCardN } from "./asked-card.js";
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
  focusN: number | null;
  canAsk?: boolean;
  next(): void;
  show(n: number): void;
  focus(n: number): void;
}

export type NodeArticle = Pick<ArticleState, "checks" | "asks" | "reviews" | "stack">;

function nextMessage(checks: CardChecks): string {
  const report = checks.takeReport();
  if (report === null) return articleStrings.nextPrompt;
  return withActionMarker(`${report}\n\n${articleStrings.nextPrompt}`, "answers", {
    slug: null,
    title: articleStrings.reportLabel,
  });
}

export function useArticle(
  messages: readonly ChatMessage[],
  options?: { prefetch?: boolean; review?: boolean; canAsk?: boolean },
): ArticleState {
  const canAsk = options?.canAsk !== false;
  const cards = useMemo(() => articleCards(messages), [messages]);
  const [currentN, setCurrentN] = useState<number | null>(null);
  const [focusN, setFocusN] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [wantNext, setWantNext] = useState(false);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [prefetched, setPrefetched] = useState<number[]>([]);
  const [autoSendN, setAutoSendN] = useState<number | null>(null);
  const [sentSeen, setSentSeen] = useState(false);
  const sentKey = useRef<string | null>(null);
  const previousMessages = useRef(messages);
  const ask = useContext(AskContext);
  const sessionId = ask?.sessionId ?? null;
  const sessionKey = sessionKeyOf({ messages, sessionId });
  const checks = useCardChecks(sessionKey);
  const asks = useLessonAsks(sessionKey, sessionId, canAsk);
  const reviews = useReviews(cards, sessionKey, sessionId, options?.review !== false, canAsk);
  const stack = useStack(sessionKey);
  const [lastSessionKey, setLastSessionKey] = useState<string | null>(sessionKey);
  const [awaitingMessages, setAwaitingMessages] = useState(false);
  const messagesChanged = previousMessages.current !== messages;
  useEffect(() => {
    previousMessages.current = messages;
  }, [messages]);
  const switched = lastSessionKey !== sessionKey;

  const view = useMemo(
    () => (cards.length === 0 ? null : articleView(cards, currentN)),
    [cards, currentN],
  );
  const currentCardN = view?.current?.card.n ?? null;
  usePublishAskedCardN(focusN ?? currentCardN);
  const lastMessage = messages[messages.length - 1];

  if (switched) {
    setLastSessionKey(sessionKey);
    setCurrentN(
      messagesChanged && cards.length > 0 ? (cards[cards.length - 1]?.card.n ?? null) : null,
    );
    setFocusN(null);
    setPending(false);
    setWantNext(false);
    setSentAt(null);
    setPrefetched([]);
    setAutoSendN(null);
    setSentSeen(false);
    setAwaitingMessages(!messagesChanged);
  } else if (awaitingMessages && messagesChanged) {
    setAwaitingMessages(false);
    setCurrentN(cards.length > 0 ? (cards[cards.length - 1]?.card.n ?? null) : null);
  }

  if (!switched && !awaitingMessages && cards.length > 0 && currentN === null) {
    setCurrentN(cards[cards.length - 1]?.card.n ?? null);
  }

  if (!switched && !awaitingMessages && pending && currentCardN !== null) {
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
      setSentSeen(false);
    } else if (sentAt !== null) {
      if (messages.length > sentAt + 1 && lastMessage?.role === "assistant" && !lastMessage.streaming) {
        setPending(false);
        setWantNext(false);
        setSentAt(null);
        setAutoSendN(null);
        setSentSeen(false);
      } else if (messages.length > sentAt) {
        if (!sentSeen) setSentSeen(true);
      } else if (sentSeen) {
        setPending(false);
        setWantNext(false);
        setSentAt(null);
        setAutoSendN(null);
        setSentSeen(false);
      }
    }
  }

  if (!canAsk && (pending || wantNext || autoSendN !== null || sentAt !== null || sentSeen)) {
    setPending(false);
    setWantNext(false);
    setSentAt(null);
    setAutoSendN(null);
    setSentSeen(false);
  }

  const layout = useMemo(() => articleLayout(messages, articleStrings.nextPrompt), [messages]);

  const busy = ask?.streaming === true;
  const asking = waitingAsk(messages) !== null || (busy && layout.ending !== null);
  const prefetch = options?.prefetch !== false;
  const canPrefetch =
    prefetch &&
    canAsk &&
    !asking &&
    !busy &&
    layout.ending === null &&
    layout.failure === null &&
    !switched &&
    !awaitingMessages &&
    view !== null &&
    ask !== null &&
    view.ahead === 0 &&
    !pending &&
    lastMessage?.role !== "user" &&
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
    setSentSeen(false);
  }

  const requestKey = autoSendN === null ? null : `${sessionKey ?? ""}:${autoSendN}`;
  useEffect(() => {
    if (requestKey === null || ask === null || !canAsk) return;
    if (sentKey.current === requestKey) return;
    sentKey.current = requestKey;
    ask.send(nextMessage(checks));
  }, [ask, canAsk, checks, requestKey]);

  const next = useCallback((): void => {
    if (view === null || !canAsk) return;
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
    setSentSeen(false);
    setPrefetched((previous) =>
      currentCardN !== null && !previous.includes(currentCardN)
        ? [...previous, currentCardN]
        : previous,
    );
    ask.send(nextMessage(checks));
  }, [ask, asking, canAsk, checks, currentCardN, messages.length, pending, view]);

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
    writing: view !== null && wantNext && canAsk,
    canAsk,
    checks,
    asks,
    reviews,
    stack,
    focusN,
    next,
    show,
    focus,
  };
}
