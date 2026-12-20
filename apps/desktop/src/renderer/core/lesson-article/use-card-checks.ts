import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { requestExercise } from "../exercise/request.js";
import { cardCheckReport, type CardCheck, type CheckStatus } from "./card-check.js";

export interface CardChecks {
  get(n: number, question: string): CardCheck;
  setDraft(n: number, question: string, text: string): void;
  submit(n: number, question: string): void;
  hint(n: number, question: string): void;
  skip(n: number, question: string): void;
  takeReport(): string | null;
}

interface ChecksState {
  key: string | null;
  map: Map<number, CardCheck>;
}

function idleCheck(n: number, question: string): CardCheck {
  return {
    n,
    question,
    draft: "",
    answer: null,
    status: "idle",
    feedback: null,
    hints: [],
    hinting: false,
    reported: false,
  };
}

function withEntry(
  map: Map<number, CardCheck>,
  n: number,
  question: string,
  change: (check: CardCheck) => CardCheck,
): Map<number, CardCheck> {
  const next = new Map(map);
  next.set(n, change(map.get(n) ?? idleCheck(n, question)));
  return next;
}

function priorHints(hints: readonly string[]): string | undefined {
  if (hints.length === 0) return undefined;
  return hints.map((hint) => `提示：${hint}`).join("\n");
}

export function useCardChecks(sessionKey: string | null): CardChecks {
  const [state, setState] = useState<ChecksState>(() => ({ key: sessionKey, map: new Map() }));
  const inFlight = useRef(new Set<string>());

  if (state.key !== sessionKey) {
    setState({ key: sessionKey, map: new Map() });
  }

  useEffect(() => {
    inFlight.current.clear();
  }, [sessionKey]);

  const active = useMemo(
    () => (state.key === sessionKey ? state.map : new Map<number, CardCheck>()),
    [sessionKey, state.key, state.map],
  );

  const write = useCallback(
    (key: string | null, change: (map: Map<number, CardCheck>) => Map<number, CardCheck>) => {
      setState((previous) => {
        const base = previous.key === key ? previous.map : new Map<number, CardCheck>();
        return { key, map: change(base) };
      });
    },
    [],
  );

  const updateIfActive = useCallback(
    (key: string | null, change: (map: Map<number, CardCheck>) => Map<number, CardCheck>) => {
      setState((previous) => {
        if (previous.key !== key) return previous;
        return { key, map: change(previous.map) };
      });
    },
    [],
  );

  const get = useCallback(
    (n: number, question: string): CardCheck => active.get(n) ?? idleCheck(n, question),
    [active],
  );

  const setDraft = useCallback(
    (n: number, question: string, text: string) => {
      write(sessionKey, (map) => withEntry(map, n, question, (check) => ({ ...check, draft: text })));
    },
    [sessionKey, write],
  );

  const submit = useCallback(
    (n: number, question: string) => {
      const current = active.get(n) ?? idleCheck(n, question);
      const answer = current.draft.trim();
      if (answer === "" || current.status === "grading") return;
      const key = `${sessionKey ?? ""}:${n}:grade`;
      if (inFlight.current.has(key)) return;
      inFlight.current.add(key);
      const prior = priorHints(current.hints);
      write(sessionKey, (map) =>
        withEntry(map, n, question, (check) => ({
          ...check,
          status: "grading",
          answer,
          feedback: null,
        })),
      );
      void requestExercise({
        kind: "grade",
        question,
        answer,
        ...(prior !== undefined ? { prior } : {}),
      })
        .then((reply) => {
          if (reply.ok) {
            const status: CheckStatus = reply.verdict ?? "partial";
            updateIfActive(sessionKey, (map) =>
              withEntry(map, n, question, (check) => ({
                ...check,
                status,
                feedback: reply.text,
              })),
            );
          } else {
            updateIfActive(sessionKey, (map) =>
              withEntry(map, n, question, (check) => ({
                ...check,
                status: "failed",
                feedback: reply.error,
              })),
            );
          }
        })
        .catch((error: unknown) => {
          updateIfActive(sessionKey, (map) =>
            withEntry(map, n, question, (check) => ({
              ...check,
              status: "failed",
              feedback: error instanceof Error ? error.message : String(error),
            })),
          );
        })
        .finally(() => {
          inFlight.current.delete(key);
        });
    },
    [active, sessionKey, updateIfActive, write],
  );

  const hint = useCallback(
    (n: number, question: string) => {
      const current = active.get(n) ?? idleCheck(n, question);
      if (current.hinting) return;
      const key = `${sessionKey ?? ""}:${n}:hint`;
      if (inFlight.current.has(key)) return;
      inFlight.current.add(key);
      write(sessionKey, (map) => withEntry(map, n, question, (check) => ({ ...check, hinting: true })));
      void requestExercise({
        kind: "hint",
        question,
        answer: current.draft || undefined,
      })
        .then((reply) => {
          updateIfActive(sessionKey, (map) =>
            withEntry(map, n, question, (check) => ({
              ...check,
              hinting: false,
              hints: reply.ok ? [...check.hints, reply.text] : check.hints,
            })),
          );
        })
        .catch(() => {
          updateIfActive(sessionKey, (map) =>
            withEntry(map, n, question, (check) => ({ ...check, hinting: false })),
          );
        })
        .finally(() => {
          inFlight.current.delete(key);
        });
    },
    [active, sessionKey, updateIfActive, write],
  );

  const skip = useCallback(
    (n: number, question: string) => {
      write(sessionKey, (map) =>
        withEntry(map, n, question, (check) => ({ ...check, status: "skipped", hinting: false })),
      );
    },
    [sessionKey, write],
  );

  const takeReport = useCallback((): string | null => {
    const report = cardCheckReport([...active.values()]);
    if (report === null) return null;
    write(sessionKey, (map) => {
      const next = new Map<number, CardCheck>();
      for (const [n, check] of map) {
        const settled =
          check.status === "right" ||
          check.status === "partial" ||
          check.status === "wrong" ||
          check.status === "skipped";
        next.set(n, settled && !check.reported ? { ...check, reported: true } : check);
      }
      return next;
    });
    return report;
  }, [active, sessionKey, write]);

  return useMemo(
    () => ({ get, setDraft, submit, hint, skip, takeReport }),
    [get, hint, setDraft, skip, submit, takeReport],
  );
}
