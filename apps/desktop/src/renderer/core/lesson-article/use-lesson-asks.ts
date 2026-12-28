import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { realNowIso } from "../today.js";
import type { ArticleCard } from "./cards.js";
import { requestLessonCall } from "./request.js";

export interface ParagraphAsk {
  paragraph: number;
  question: string;
  answer: string | null;
  error: string | null;
  at: string;
}

export interface LessonAsks {
  notesOf(card: ArticleCard): ParagraphAsk[];
  ask(card: ArticleCard, paragraph: number, question: string): void;
  busy(card: ArticleCard, paragraph: number): boolean;
}

interface LocalAsk extends ParagraphAsk {
  id: number;
  toolCallId: string;
}

interface AsksState {
  key: string | null;
  list: LocalAsk[];
}

function compareAt(a: ParagraphAsk, b: ParagraphAsk): number {
  return a.at < b.at ? -1 : a.at > b.at ? 1 : 0;
}

function dedupe(asks: ParagraphAsk[]): ParagraphAsk[] {
  const seen = new Set<string>();
  const out: ParagraphAsk[] = [];
  for (const ask of [...asks].sort(compareAt)) {
    const key = `${ask.at}|${ask.paragraph}|${ask.question}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ask);
  }
  return out;
}

function stripLocal(ask: LocalAsk): ParagraphAsk {
  return {
    paragraph: ask.paragraph,
    question: ask.question,
    answer: ask.answer,
    error: ask.error,
    at: ask.at,
  };
}

export function useLessonAsks(
  sessionKey: string | null,
  sessionId: string | null,
  canAsk = true,
): LessonAsks {
  const [state, setState] = useState<AsksState>(() => ({ key: sessionKey, list: [] }));
  const inFlight = useRef(new Set<string>());
  const nextId = useRef(0);

  if (state.key !== sessionKey) {
    setState({ key: sessionKey, list: [] });
  }

  useEffect(() => {
    inFlight.current.clear();
  }, [sessionKey]);

  const active = useMemo(
    () => (state.key === sessionKey ? state.list : []),
    [sessionKey, state.key, state.list],
  );

  const write = useCallback(
    (key: string | null, change: (list: LocalAsk[]) => LocalAsk[]) => {
      setState((previous) => {
        const base = previous.key === key ? previous.list : [];
        return { key, list: change(base) };
      });
    },
    [],
  );

  const updateIfActive = useCallback(
    (key: string | null, change: (list: LocalAsk[]) => LocalAsk[]) => {
      setState((previous) => {
        if (previous.key !== key) return previous;
        return { key, list: change(previous.list) };
      });
    },
    [],
  );

  const busy = useCallback(
    (card: ArticleCard, paragraph: number): boolean =>
      active.some(
        (ask) =>
          ask.toolCallId === card.toolCallId &&
          ask.paragraph === paragraph &&
          ask.answer === null &&
          ask.error === null,
      ),
    [active],
  );

  const notesOf = useCallback(
    (card: ArticleCard): ParagraphAsk[] => {
      const history: ParagraphAsk[] = (card.card.notes ?? []).map((note) => ({
        paragraph: note.paragraph,
        question: note.question,
        answer: note.answer,
        error: null,
        at: note.at,
      }));
      const local = active
        .filter((ask) => ask.toolCallId === card.toolCallId)
        .map(stripLocal);
      return dedupe([...history, ...local]);
    },
    [active],
  );

  const ask = useCallback(
    (card: ArticleCard, paragraph: number, question: string) => {
      const text = question.trim();
      if (!canAsk || text === "" || busy(card, paragraph)) return;
      const key = `${sessionKey ?? ""}:${card.toolCallId}:${paragraph}`;
      if (inFlight.current.has(key)) return;
      inFlight.current.add(key);
      const entry: LocalAsk = {
        id: nextId.current++,
        toolCallId: card.toolCallId,
        paragraph,
        question: text,
        answer: null,
        error: null,
        at: realNowIso(),
      };
      write(sessionKey, (list) => [...list, entry]);
      void requestLessonCall({
        kind: "ask",
        toolCallId: card.toolCallId,
        paragraph,
        question: text,
        ...(sessionId !== null ? { sessionId } : {}),
      })
        .then((reply) => {
          updateIfActive(sessionKey, (list) =>
            list.map((item) => {
              if (item.id !== entry.id) return item;
              if (reply.ok && reply.kind === "ask") {
                return {
                  ...item,
                  paragraph: reply.note.paragraph,
                  question: reply.note.question,
                  answer: reply.note.answer,
                  error: null,
                  at: reply.note.at,
                };
              }
              if (!reply.ok) return { ...item, error: reply.error };
              return item;
            }),
          );
        })
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          updateIfActive(sessionKey, (list) =>
            list.map((item) => (item.id === entry.id ? { ...item, error: message } : item)),
          );
        })
        .finally(() => {
          inFlight.current.delete(key);
        });
    },
    [busy, canAsk, sessionId, sessionKey, updateIfActive, write],
  );

  return useMemo(() => ({ notesOf, ask, busy }), [ask, busy, notesOf]);
}
