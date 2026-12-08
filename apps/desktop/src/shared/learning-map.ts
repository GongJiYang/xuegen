/** 学习地图（plan-map-1208 ④）：`skills/cycle-plan/map.mjs subjects --json`、`map.mjs route --json`。 */
export type MapState = "now" | "aux" | "done" | "todo" | "off";

export interface MapSubject {
  id: string | null;
  name: string;
  state: MapState;
  cycle: string | null;
  lessons: { done: number; total: number } | null;
  reading: { done: number; total: number } | null;
  concepts: number;
  related: string[];
}

export interface LearningMap {
  date: string;
  route: string | null;
  cycle: string | null;
  layers: { name: string; subjects: MapSubject[] }[];
  counts: { subjects: number; now: number; aux: number; concepts: number };
}

export interface MapRouteSubject {
  name: string;
  title: string | null;
  lessons: number | null;
  done: number | null;
}

export interface MapRouteRow {
  id: string;
  start: string;
  end: string;
  plannedEnd: string;
  status: string;
  recovery: boolean;
  when: "past" | "now" | "next" | "later";
  main: MapRouteSubject[];
  aux: string[];
  missing: number;
}

export interface MapRoute {
  date: string;
  route: string | null;
  current: string | null;
  rows: MapRouteRow[];
  counts: { cycles: number; filled: number; missing: number };
}

export type LearningMapRequest =
  | { kind: "map.subjects"; today: string }
  | { kind: "map.route"; today: string };

export interface LearningMapResponseMap {
  "map.subjects": LearningMap;
  "map.route": MapRoute;
}
