import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { LessonReview } from "@shared/lesson-calls.js";
import { withActionMarker } from "../chat/action-marker.js";
import { AskContext } from "../chat/ask-context.js";
import type { ArticleCard } from "./cards.js";
import { requestLessonCall } from "./request.js";
import { articleStrings } from "./strings.js";

export type ReviewState =
  | { status: "none" }
  | { status: "checking" }
  | { status: "done"; review: LessonReview }
  | { status: "failed"; error: string };

export interface Reviews {
  stateOf(card: ArticleCard): ReviewState;
  dismissed(card: ArticleCard): boolean;
  dismiss(card: ArticleCard): void;
  fix(card: ArticleCard): void;
  fixedCount(): number;
}

type LocalReview =
  | { status: "checking" }
  | { status: "done"; review: LessonReview }
  | { status: "failed"; error: string };

interface ReviewsState {
  key: string | null;
  results: Map<string, LocalReview>;
  dismissed: Set<string>;
}

const EMPTY_RESULTS: Map<string, LocalReview> = new Map();
const EMPTY_DISMISSED: Set<string> = new Set();

function emptyState(key: string | null): ReviewsState {
  return { key, results: new Map(), dismissed: new Set() };
}

function withResult(
  results: Map<string, LocalReview>,
  toolCallId: string,
  result: LocalReview,
): Map<string, LocalReview> {
  const next = new Map(results);
  next.set(toolCallId, result);
  return next;
}

function doneReview(result: LocalReview | undefined): LessonReview | null {
  return result !== undefined && result.status === "done" ? result.review : null;
}

export function useReviews(
  cards: readonly ArticleCard[],
  sessionKey: string | null,
  sessionId: string | null,
  review = true,
  canAsk = true,
): Reviews {
  const [state, setState] = useState<ReviewsState>(() => emptyState(sessionKey));
  const sessionRef = useRef(sessionKey);
  const sessionIdRef = useRef(sessionId);
  const cardsRef = useRef(cards);
  const requestedRef = useRef(new Set<string>());
  const queueRef = useRef<string[]>([]);
  const inFlightRef = useRef(new Set<string>());
  const fixedRef = useRef(new Set<string>());
  const enabledRef = useRef(review);
  const pumpRef = useRef<(key: string | null) => void>(() => undefined);
  const ask = useContext(AskContext);

  if (state.key !== sessionKey) setState(emptyState(sessionKey));

  const updateIfActive = useCallback(
    (key: string | null, change: (state: ReviewsState) => ReviewsState) => {
      setState((previous) => (previous.key === key ? change(previous) : previous));
    },
    [],
  );

  const pump = useCallback(
    (key: string | null): void => {
      if (!enabledRef.current) return;
      while (inFlightRef.current.size < 2 && queueRef.current.length > 0) {
        const toolCallId = queueRef.current.shift();
        if (toolCallId === undefined) break;
        if (inFlightRef.current.has(toolCallId)) continue;
        const entry = cardsRef.current.find((card) => card.toolCallId === toolCallId);
        if (entry === undefined || entry.status !== "success" || entry.card.review !== undefined) continue;
        inFlightRef.current.add(toolCallId);
        const sid = sessionIdRef.current;
        void requestLessonCall(
          {
            kind: "review",
            toolCallId,
            ...(sid !== null ? { sessionId: sid } : {}),
          },
          180000,
        )
          .then((reply) => {
            if (reply.ok && reply.kind === "review") {
              updateIfActive(key, (previous) => ({
                ...previous,
                results: withResult(previous.results, toolCallId, {
                  status: "done",
                  review: reply.review,
                }),
              }));
              return;
            }
            const error = reply.ok ? articleStrings.reviewFailed : reply.error;
            updateIfActive(key, (previous) => ({
              ...previous,
              results: withResult(previous.results, toolCallId, { status: "failed", error }),
            }));
          })
          .catch((error: unknown) => {
            const message = error instanceof Error ? error.message : String(error);
            updateIfActive(key, (previous) => ({
              ...previous,
              results: withResult(previous.results, toolCallId, { status: "failed", error: message }),
            }));
          })
          .finally(() => {
            if (sessionRef.current !== key) return;
            inFlightRef.current.delete(toolCallId);
            pumpRef.current(key);
          });
      }
    },
    [updateIfActive],
  );

  useEffect(() => {
    pumpRef.current = pump;
  }, [pump]);

  useEffect(() => {
    cardsRef.current = cards;
    sessionIdRef.current = sessionId;
  }, [cards, sessionId]);

  useEffect(() => {
    enabledRef.current = review;
    if (sessionRef.current !== sessionKey) {
      sessionRef.current = sessionKey;
      requestedRef.current.clear();
      queueRef.current = [];
      inFlightRef.current.clear();
      fixedRef.current.clear();
    }
    if (!review) {
      for (const entry of cards) requestedRef.current.add(entry.toolCallId);
      queueRef.current = [];
      updateIfActive(sessionKey, (previous) => {
        let changed = false;
        const results = new Map(previous.results);
        for (const [id, result] of results) {
          if (result.status === "checking" && !inFlightRef.current.has(id)) {
            results.delete(id);
            changed = true;
          }
        }
        return changed ? { ...previous, results } : previous;
      });
      return;
    }
    const fresh = cards.filter(
      (entry) =>
        entry.status === "success" &&
        entry.card.review === undefined &&
        !requestedRef.current.has(entry.toolCallId),
    );
    if (fresh.length > 0) {
      const ids = fresh.map((entry) => entry.toolCallId);
      for (const id of ids) requestedRef.current.add(id);
      queueRef.current.push(...ids);
      updateIfActive(sessionKey, (previous) => {
        const results = new Map(previous.results);
        for (const id of ids) {
          if (!results.has(id)) results.set(id, { status: "checking" });
        }
        return { ...previous, results };
      });
    }
    pump(sessionKey);
  }, [cards, sessionKey, review, updateIfActive, pump]);

  const activeResults = useMemo(
    () => (state.key === sessionKey ? state.results : EMPTY_RESULTS),
    [state, sessionKey],
  );
  const activeDismissed = useMemo(
    () => (state.key === sessionKey ? state.dismissed : EMPTY_DISMISSED),
    [state, sessionKey],
  );

  const stateOf = useCallback(
    (card: ArticleCard): ReviewState => {
      if (card.card.review !== undefined) return { status: "done", review: card.card.review };
      const local = activeResults.get(card.toolCallId);
      if (local !== undefined) return local;
      return { status: "none" };
    },
    [activeResults],
  );

  const dismissed = useCallback(
    (card: ArticleCard): boolean => activeDismissed.has(card.toolCallId),
    [activeDismissed],
  );

  const dismiss = useCallback(
    (card: ArticleCard): void => {
      updateIfActive(sessionKey, (previous) => {
        if (previous.dismissed.has(card.toolCallId)) return previous;
        const next = new Set(previous.dismissed);
        next.add(card.toolCallId);
        return { ...previous, dismissed: next };
      });
    },
    [sessionKey, updateIfActive],
  );

  const fix = useCallback(
    (card: ArticleCard): void => {
      if (!canAsk || ask === null) return;
      if (fixedRef.current.has(card.toolCallId)) return;
      const review = card.card.review ?? doneReview(activeResults.get(card.toolCallId));
      if (review === null || review.verdict !== "doubt" || review.issues.length === 0) return;
      fixedRef.current.add(card.toolCallId);
      ask.send(
        withActionMarker(articleStrings.fixPrompt(card.card.n, review.issues), "answers", {
          slug: null,
          title: articleStrings.fixLabel(card.card.n),
        }),
      );
    },
    [activeResults, ask, canAsk],
  );

  const fixedCount = useCallback((): number => fixedRef.current.size, []);

  return useMemo(
    () => ({ stateOf, dismissed, dismiss, fix, fixedCount }),
    [dismiss, dismissed, fix, fixedCount, stateOf],
  );
}
