import type { SubjectStructure } from "@shared/subject-structure.js";
import { useBoardResource } from "../board/use-resource.js";
import type { AsyncState } from "../board/state.js";
import * as client from "../client.js";
import { todayKey } from "../today.js";

export interface StructureResource {
  state: AsyncState<SubjectStructure>;
}

export function useStructure(subject: string | null): StructureResource {
  const today = todayKey();
  const resource = useBoardResource<SubjectStructure | null>(() => {
    if (subject === null) return Promise.resolve({ ok: true, data: null } as const);
    return client.data({ kind: "subject.structure", subject, today });
  }, [subject, today]);
  const state = resource.state;
  if (state.status !== "ready") return { state };
  if (state.value === null) return { state: { status: "loading" } };
  return { state: { status: "ready", value: state.value } };
}
