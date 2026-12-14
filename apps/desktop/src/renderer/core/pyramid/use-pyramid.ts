import type { AsyncState } from "../board/state.js";
import { useSubjectOutline } from "../subject/use-subject-outline.js";
import { todayKey } from "../today.js";
import { pyramidTree, type PyramidOptions, type PyramidTree } from "./pyramid-tree.js";

export interface PyramidResource {
  state: AsyncState<PyramidTree | null>;
}

export function usePyramid(
  subject: string | null,
  subjectTitle: string,
  options?: PyramidOptions,
): PyramidResource {
  const today = todayKey();
  const outline = useSubjectOutline(subject, today);
  if (outline.state.status !== "ready") return { state: outline.state };
  const view = outline.state.value;
  return {
    state: {
      status: "ready",
      value: view === null ? null : pyramidTree(view, subjectTitle, today, options),
    },
  };
}
