import { pickSubjectHomeCanvas } from "@shared/canvas-home.js";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { hasBusyFinish } from "./finish-core.js";
import { hasBusyTeach } from "./teach-state.js";

export function isSubjectWriting(canvases: readonly CanvasListItem[], subjectId: string): boolean {
  const home = pickSubjectHomeCanvas(canvases, subjectId);
  const related = canvases.filter((item) => item.id === home?.id || item.subject === subjectId);
  return related.some((item) => hasBusyTeach(item.id) || hasBusyFinish(item.id));
}
