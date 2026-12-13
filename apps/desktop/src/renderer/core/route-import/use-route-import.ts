import { useRef, useState } from "react";
import type { RouteShape } from "@shared/route-draft.js";
import { data } from "../client.js";
import { todayKey } from "../today.js";
import { routeReviewView, type RouteReviewView } from "./review-view.js";
import { isPlanFile, newRouteSlug } from "./slug.js";
import { requestRouteRead } from "./request.js";
import { ensureFillDraft } from "./fill-draft.js";
import { routeImportStrings as s } from "./strings.js";

export type ImportPhase =
  | { step: "pick"; error: string | null }
  | { step: "reading"; name: string }
  | { step: "failed"; name: string; message: string }
  | { step: "review"; slug: string; view: RouteReviewView }
  | { step: "accepted" };

export type PlanInput = { path: string; name: string } | { text: string };

export interface RouteImport {
  phase: ImportPhase;
  busy: boolean;
  error: string | null;
  pick: (input: PlanInput) => void;
  reread: () => void;
  openDraft: (slug: string) => void;
  setShape: (shape: RouteShape) => void;
  keep: () => void;
  accept: () => void;
  drop: () => void;
  reset: () => void;
  askText: () => string | null;
}

interface Remembered {
  input: PlanInput;
  slug: string;
}

export function useRouteImport(onChanged: () => void): RouteImport {
  const [phase, setPhase] = useState<ImportPhase>({ step: "pick", error: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remembered = useRef<Remembered | null>(null);
  const inFlight = useRef(false);
  const gen = useRef(0);

  const nameOf = (input: PlanInput): string => ("path" in input ? input.name : s.pasteLabel);

  const read = async (input: PlanInput, slug: string, token: number): Promise<void> => {
    const name = nameOf(input);
    setPhase({ step: "reading", name });
    const reply = await requestRouteRead("path" in input ? { slug, path: input.path } : { slug, text: input.text });
    if (token !== gen.current) return;
    if (!reply.ok) {
      setPhase({ step: "failed", name, message: s.readFailed(reply.error) });
      return;
    }
    const shown = await data({ kind: "route.show", slug, today: todayKey() });
    if (token !== gen.current) return;
    if (!shown.ok) {
      setPhase({ step: "failed", name, message: s.readFailed(shown.error) });
      return;
    }
    setPhase({ step: "review", slug, view: routeReviewView(shown.data) });
  };

  const pick = (input: PlanInput): void => {
    if ("path" in input && !isPlanFile(input.name)) {
      setPhase({ step: "pick", error: s.badType });
      return;
    }
    const token = ++gen.current;
    setError(null);
    void (async () => {
      const drafts = await data({ kind: "route.drafts" });
      if (token !== gen.current) return;
      if (!drafts.ok) {
        setPhase({ step: "failed", name: nameOf(input), message: s.readFailed(drafts.error) });
        return;
      }
      const slug = newRouteSlug(
        todayKey(),
        drafts.data.map((entry) => entry.slug),
      );
      remembered.current = { input, slug };
      await read(input, slug, token);
    })();
  };

  const reread = (): void => {
    const saved = remembered.current;
    if (saved === null) return;
    const token = ++gen.current;
    setError(null);
    void read(saved.input, saved.slug, token);
  };

  const openDraft = (slug: string): void => {
    const token = ++gen.current;
    setError(null);
    void (async () => {
      const shown = await data({ kind: "route.show", slug, today: todayKey() });
      if (token !== gen.current) return;
      if (!shown.ok) {
        setPhase({ step: "failed", name: slug, message: shown.error });
        return;
      }
      setPhase({ step: "review", slug, view: routeReviewView(shown.data) });
    })();
  };

  const setShape = (shape: RouteShape): void => {
    if (phase.step !== "review" || inFlight.current) return;
    const slug = phase.slug;
    const token = gen.current;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        const result = await data({ kind: "route.setShape", slug, shape });
        if (token !== gen.current) return;
        if (!result.ok) {
          setError(s.failed(result.error));
          return;
        }
        const shown = await data({ kind: "route.show", slug, today: todayKey() });
        if (token !== gen.current) return;
        if (!shown.ok) {
          setError(s.failed(shown.error));
          return;
        }
        setError(null);
        setPhase({ step: "review", slug, view: routeReviewView(shown.data) });
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    })();
  };

  const keep = (): void => {
    gen.current += 1;
    setError(null);
    setPhase({ step: "pick", error: null });
    onChanged();
  };

  const accept = (): void => {
    if (phase.step !== "review" || !phase.view.canAccept || inFlight.current) return;
    const slug = phase.slug;
    const token = gen.current;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        const result = await data({ kind: "route.accept", slug, today: todayKey() });
        if (!result.ok) {
          if (token !== gen.current) return;
          setError(s.failed(result.error));
          return;
        }
        onChanged();
        if (token !== gen.current) return;
        const ensured = await ensureFillDraft();
        if (token !== gen.current) return;
        if (!ensured.ok) {
          setError(s.failed(ensured.error));
          return;
        }
        setPhase({ step: "accepted" });
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    })();
  };

  const drop = (): void => {
    if (phase.step !== "review" || inFlight.current) return;
    const slug = phase.slug;
    const token = gen.current;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        const result = await data({ kind: "route.drop", slug });
        if (token !== gen.current) return;
        if (!result.ok) {
          setError(s.failed(result.error));
          return;
        }
        setPhase({ step: "pick", error: null });
        onChanged();
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    })();
  };

  const reset = (): void => {
    gen.current += 1;
    remembered.current = null;
    setError(null);
    setPhase({ step: "pick", error: null });
  };

  const askText = (): string | null => {
    const saved = remembered.current;
    if (saved === null) return null;
    return s.askPrompt("path" in saved.input ? saved.input.path : s.pasteLabel);
  };

  return { phase, busy, error, pick, reread, openDraft, setShape, keep, accept, drop, reset, askText };
}
