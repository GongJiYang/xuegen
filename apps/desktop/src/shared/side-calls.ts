import { isExerciseRequest } from "./exercise.js";
import { isLessonCallRequest } from "./lesson-calls.js";
import { isRouteReadRequest } from "./route-read.js";
import { isMaterialSplitRequest } from "./material-split.js";

export function isSideCallRequest(value: Record<string, unknown>): boolean {
  switch (value.type) {
    case "exercise":
      return isExerciseRequest(value);
    case "route-read":
      return isRouteReadRequest(value);
    case "material-split":
      return isMaterialSplitRequest(value);
    case "lesson-call":
      return isLessonCallRequest(value);
    default:
      return false;
  }
}
