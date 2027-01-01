/** The subject skeleton for 总进度 (`subjects.mjs list`), for the given day. */

import type { SubjectsOverview } from "@shared/data-protocol.js";
import * as client from "../client.js";
import { todayKey } from "../today.js";
import { useBoardResource, type BoardResource } from "./use-resource.js";

export function useSubjects(): BoardResource<SubjectsOverview> {
  return useBoardResource(() => client.data({ kind: "subjects.list", date: todayKey() }), []);
}

export function subjectLayersOf(overview: SubjectsOverview): Record<string, string> {
  return Object.fromEntries(overview.subjects.map((subject) => [subject.slug, subject.layer]));
}
