import { isExerciseRequest } from "./exercise.js";
import { isLessonCallRequest } from "./lesson-calls.js";
import { isRouteReadRequest } from "./route-read.js";
import { isMaterialSplitRequest } from "./material-split.js";
import { isCanvasTeachRequest } from "./canvas-teach.js";
import { isCanvasAskRequest, isCanvasGradeRequest } from "./canvas-ask.js";
import { isCanvasLinkRequest } from "./canvas-link.js";
import { isCanvasReviewRequest } from "./canvas-review.js";
import { isCanvasFindRequest } from "./canvas-find.js";
import { isCanvasFinishRequest } from "./canvas-finish.js";

export function isSideCallRequest(value: Record<string, unknown>): boolean {
  switch (value.type) {
    case "exercise":
      return isExerciseRequest(value);
    case "route-read":
      return isRouteReadRequest(value);
    case "material-split":
      return isMaterialSplitRequest(value);
    case "canvas-teach":
      return isCanvasTeachRequest(value);
    case "canvas-ask":
      return isCanvasAskRequest(value);
    case "canvas-grade":
      return isCanvasGradeRequest(value);
    case "canvas-link":
      return isCanvasLinkRequest(value);
    case "canvas-review":
      return isCanvasReviewRequest(value);
    case "canvas-find":
      return isCanvasFindRequest(value);
    case "canvas-finish":
      return isCanvasFinishRequest(value);
    case "lesson-call":
      return isLessonCallRequest(value);
    default:
      return false;
  }
}
