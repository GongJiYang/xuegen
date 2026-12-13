export type RoutePractice = "book" | "list" | "tutor";

export interface RouteMaterial {
  subject: string;
  title: string;
  shelf: string | null;
  ref: string | null;
  chapters: string[] | null;
  lessons: number | null;
  practice: RoutePractice | null;
}

export type RouteDraftEntry =
  | { slug: string; title: string; cycles: number; filled: number; subjects: number; updated: string }
  | { slug: string; error: string };

export interface RouteRow {
  id: string;
  start: string;
  end: string;
  main: string[];
  aux: string[];
  status: string;
  recovery: boolean;
}

export interface RouteDiff {
  same: string[];
  changed: {
    id: string;
    main: { from: string[]; to: string[] } | null;
    aux: { from: string[]; to: string[] } | null;
  }[];
  added: string[];
  removed: string[];
}

export interface RouteShape {
  cycleWeeks: number;
  deepPerWeek: number;
  recovery: { every: number; weeks: number } | null;
}

export interface RouteShow {
  slug: string;
  title: string;
  shape: RouteShape;
  source: {
    ref: string;
    lines: Partial<Record<"cycles" | "cycleWeeks" | "recovery" | "deepPerWeek", number | string>>;
    missed: string[];
  };
  rows: RouteRow[];
  kept: string[];
  problems: string[];
  notes: string[];
  materials: {
    subject: string;
    cycle: string | null;
    lessons: number | null;
    weeks: number | null;
    title: string | null;
    shelf: string | null;
    ref: string | null;
    practice: RoutePractice | null;
  }[];
  diff: RouteDiff;
}

export interface RouteCandidate {
  title: string;
  shelf: string | null;
  ref: string | null;
  registered: boolean;
  hasToc: boolean;
  lessons: number | null;
}

export interface RouteCandidates {
  subject: string;
  id: string | null;
  items: RouteCandidate[];
  reason: string | null;
}

export type RouteDraftRequest =
  | { kind: "route.drafts" }
  | { kind: "route.show"; slug: string; today: string }
  | { kind: "route.candidates"; subject: string }
  | { kind: "route.fromRoute"; slug: string }
  | {
      kind: "route.setMaterial";
      slug: string;
      material: {
        subject: string;
        title: string;
        shelf: string | null;
        ref: string | null;
        practice: RoutePractice | null;
        lessons: number | null;
      };
    }
  | { kind: "route.unsetMaterial"; slug: string; subject: string }
  | { kind: "route.setShape"; slug: string; shape: RouteShape }
  | { kind: "route.accept"; slug: string; today: string }
  | { kind: "route.drop"; slug: string };

export interface RouteDraftResponseMap {
  "route.drafts": RouteDraftEntry[];
  "route.show": RouteShow;
  "route.candidates": RouteCandidates;
  "route.fromRoute": { ok: true; slug: string; cycles: number; materials: number };
  "route.setMaterial": { ok: true; slug: string; subject: string };
  "route.unsetMaterial": { ok: true; slug: string; subject: string };
  "route.setShape": { ok: true; slug: string };
  "route.accept": { ok: true; slug: string; cycles: number; materials: number; jj: string };
  "route.drop": { ok: true; slug: string; dropped: boolean };
}
