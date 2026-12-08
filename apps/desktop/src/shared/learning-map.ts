/** 学习地图（plan-map-1208 ④）：`skills/cycle-plan/map.mjs subjects --json`。 */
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

export type LearningMapRequest = { kind: "map.subjects"; today: string };

export interface LearningMapResponseMap {
  "map.subjects": LearningMap;
}
