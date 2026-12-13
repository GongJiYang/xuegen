import { useRef, useState } from "react";
import type { RouteCandidates, RoutePractice, RouteShow } from "@shared/route-draft.js";
import { data } from "../client.js";
import { todayKey } from "../today.js";
import { candidateRows, firstSubject, routeFillView, type CandidateRow, type RouteFillView } from "./fill-view.js";
import { ensureFillDraft, FILL_SLUG } from "./fill-draft.js";
import { routeImportStrings as s } from "./strings.js";

type Material = RouteShow["materials"][number];
type Candidates = { rows: CandidateRow[]; empty: string | null } | "loading" | { error: string };

export type FillPhase =
  | { step: "closed" }
  | { step: "loading" }
  | { step: "failed"; message: string }
  | { step: "open"; view: RouteFillView; candidates: Candidates }
  | { step: "written"; line: string };

export interface RouteFill {
  phase: FillPhase;
  busy: boolean;
  error: string | null;
  open: (cycle: string | null) => void;
  select: (subject: string) => void;
  next: () => void;
  prev: () => void;
  choose: (pick: { title: string; shelf: string | null; ref: string | null }) => void;
  setPractice: (practice: RoutePractice | null) => void;
  practice: RoutePractice | null;
  write: () => void;
  close: () => void;
  shelfBooks: () => Promise<{ slug: string; title: string }[]>;
}

export function useRouteFill(onChanged: () => void): RouteFill {
  const [phase, setPhase] = useState<FillPhase>({ step: "closed" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tempPractice, setTempPractice] = useState<RoutePractice | null>(null);
  const currentRef = useRef<string | null>(null);
  const showRef = useRef<RouteShow | null>(null);
  const cacheRef = useRef<Map<string, RouteCandidates>>(new Map());
  const inFlight = useRef(false);
  const gen = useRef(0);

  const viewFor = (subject: string | null): RouteFillView | null => {
    const show = showRef.current;
    return show === null ? null : routeFillView(show, subject);
  };

  const materialFor = (subject: string | null): Material | null => {
    if (subject === null) return null;
    return viewFor(subject)?.detail?.material ?? null;
  };

  const candidatesFor = (subject: string | null): Candidates => {
    if (subject === null) return "loading";
    const found = cacheRef.current.get(subject);
    return found === undefined ? "loading" : candidateRows(found, materialFor(subject));
  };

  const applyCandidates = (subject: string, next: Candidates): void => {
    if (currentRef.current !== subject) return;
    const view = viewFor(subject);
    if (view === null) return;
    setPhase((prev) => (prev.step === "open" ? { step: "open", view, candidates: next } : prev));
  };

  const loadCandidates = async (subject: string | null): Promise<void> => {
    if (subject === null) return;
    const cached = cacheRef.current.get(subject);
    if (cached !== undefined) {
      applyCandidates(subject, candidateRows(cached, materialFor(subject)));
      return;
    }
    applyCandidates(subject, "loading");
    const result = await data({ kind: "route.candidates", subject });
    if (!result.ok) {
      applyCandidates(subject, { error: s.failed(result.error) });
      return;
    }
    cacheRef.current.set(subject, result.data);
    applyCandidates(subject, candidateRows(result.data, materialFor(subject)));
  };

  const showSubject = (subject: string | null): void => {
    const view = viewFor(subject);
    if (view === null) return;
    currentRef.current = subject;
    setTempPractice(null);
    setPhase({ step: "open", view, candidates: candidatesFor(subject) });
    void loadCandidates(subject);
  };

  const refresh = (show: RouteShow): void => {
    showRef.current = show;
    const subject = currentRef.current;
    const view = routeFillView(show, subject);
    setPhase((prev) =>
      prev.step === "open" ? { step: "open", view, candidates: candidatesFor(subject) } : prev,
    );
  };

  const open = (cycle: string | null): void => {
    const token = ++gen.current;
    setError(null);
    setPhase({ step: "loading" });
    void (async () => {
      const ensured = await ensureFillDraft();
      if (token !== gen.current) return;
      if (!ensured.ok) {
        setPhase({ step: "failed", message: s.failed(ensured.error) });
        return;
      }
      const shown = await data({ kind: "route.show", slug: FILL_SLUG, today: todayKey() });
      if (token !== gen.current) return;
      if (!shown.ok) {
        setPhase({ step: "failed", message: s.failed(shown.error) });
        return;
      }
      showRef.current = shown.data;
      const subject = firstSubject(routeFillView(shown.data, null), cycle);
      currentRef.current = subject;
      setTempPractice(null);
      const view = routeFillView(shown.data, subject);
      setPhase({ step: "open", view, candidates: candidatesFor(subject) });
      void loadCandidates(subject);
    })();
  };

  const select = (subject: string): void => {
    if (phase.step !== "open") return;
    showSubject(subject);
  };

  const stepBy = (delta: number): void => {
    if (phase.step !== "open") return;
    const order = phase.view.order;
    const index = currentRef.current === null ? -1 : order.indexOf(currentRef.current);
    if (index < 0) return;
    const next = order[index + delta];
    if (next === undefined) return;
    showSubject(next);
  };

  const material = phase.step === "open" ? phase.view.detail?.material ?? null : null;
  const practice = material === null ? tempPractice : material.practice;

  const setPractice = (next: RoutePractice | null): void => {
    if (phase.step !== "open") return;
    const subject = currentRef.current;
    if (subject === null) return;
    const current = phase.view.detail?.material ?? null;
    if (current === null) {
      setTempPractice(next);
      return;
    }
    if (inFlight.current) return;
    const token = gen.current;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        const result = await data({
          kind: "route.setMaterial",
          slug: FILL_SLUG,
          material: {
            subject,
            title: current.title ?? subject,
            shelf: current.shelf,
            ref: current.ref,
            practice: next,
            lessons: null,
          },
        });
        if (token !== gen.current) return;
        if (!result.ok) {
          setError(s.failed(result.error));
          return;
        }
        const shown = await data({ kind: "route.show", slug: FILL_SLUG, today: todayKey() });
        if (token !== gen.current) return;
        if (!shown.ok) {
          setError(s.failed(shown.error));
          return;
        }
        setError(null);
        refresh(shown.data);
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    })();
  };

  const choose = (pick: { title: string; shelf: string | null; ref: string | null }): void => {
    if (phase.step !== "open" || inFlight.current) return;
    const subject = currentRef.current;
    if (subject === null) return;
    const token = gen.current;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        const result = await data({
          kind: "route.setMaterial",
          slug: FILL_SLUG,
          material: {
            subject,
            title: pick.title,
            shelf: pick.shelf,
            ref: pick.ref,
            practice,
            lessons: null,
          },
        });
        if (token !== gen.current) return;
        if (!result.ok) {
          setError(s.failed(result.error));
          return;
        }
        const shown = await data({ kind: "route.show", slug: FILL_SLUG, today: todayKey() });
        if (token !== gen.current) return;
        if (!shown.ok) {
          setError(s.failed(shown.error));
          return;
        }
        setError(null);
        refresh(shown.data);
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    })();
  };

  const write = (): void => {
    if (phase.step !== "open" || !phase.view.canWrite || inFlight.current) return;
    const token = gen.current;
    const filled = phase.view.filled;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        const result = await data({ kind: "route.accept", slug: FILL_SLUG, today: todayKey() });
        if (token !== gen.current) return;
        if (!result.ok) {
          setError(s.failed(result.error));
          return;
        }
        setPhase({ step: "written", line: s.written(filled) });
        onChanged();
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    })();
  };

  const close = (): void => {
    gen.current += 1;
    setError(null);
    setPhase({ step: "closed" });
    onChanged();
  };

  const shelfBooks = async (): Promise<{ slug: string; title: string }[]> => {
    const result = await data({ kind: "shelf.list" });
    if (!result.ok) return [];
    const books: { slug: string; title: string }[] = [];
    for (const book of result.data) {
      if (typeof book.title === "string") books.push({ slug: book.slug, title: book.title });
    }
    return books;
  };

  return {
    phase,
    busy,
    error,
    open,
    select,
    next: () => stepBy(1),
    prev: () => stepBy(-1),
    choose,
    setPractice,
    practice,
    write,
    close,
    shelfBooks,
  };
}
