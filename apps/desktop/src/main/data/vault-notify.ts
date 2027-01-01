import type { DataRequest, DataResponse } from "../../shared/data-protocol.js";
import { handleDataRequest } from "./handler.js";

const VAULT_WRITE_KINDS: ReadonlySet<DataRequest["kind"]> = new Set<DataRequest["kind"]>([
  "calendar.write",
  "canvas.addMaterial",
  "canvas.assignSection",
  "canvas.create",
  "canvas.fromCourse",
  "canvas.openSubject",
  "canvas.patch",
  "canvas.restore",
  "canvas.startLesson",
  "canvas.trash",
  "canvas.unassignSection",
  "cards.add",
  "cards.sync",
  "course.afterDone",
  "course.compactApply",
  "course.end",
  "course.feedback",
  "course.finish",
  "course.resume",
  "course.stop",
  "course.unfinish",
  "cycle.accept",
  "history.undo",
  "papers.cards",
  "papers.drop",
  "papers.priority",
  "plan.draftAccept",
  "plan.draftDrop",
  "plan.undo",
  "prefs.remove",
  "route.accept",
  "route.drop",
  "route.fromRoute",
  "route.setMaterial",
  "route.setShape",
  "route.unsetMaterial",
  "routine.edit",
  "shelf.card",
  "subject.create",
  "subject.rename",
  "shelf.cards",
  "shelf.digestSeen",
  "shelf.done",
  "shelf.draftAccept",
  "shelf.draftDrop",
  "shelf.extract",
  "shelf.mode",
  "sidebar.update",
]);

const CANVAS_WRITE_KINDS: ReadonlySet<DataRequest["kind"]> = new Set<DataRequest["kind"]>([
  "canvas.assignSection",
  "canvas.create",
  "canvas.fromCourse",
  "canvas.openSubject",
  "canvas.patch",
  "canvas.restore",
  "canvas.startLesson",
  "canvas.trash",
  "canvas.unassignSection",
  "sidebar.update",
]);

export function writesVault(kind: DataRequest["kind"]): boolean {
  return VAULT_WRITE_KINDS.has(kind);
}

export function writeScope(kind: DataRequest["kind"]): "canvas" | "all" | null {
  if (!writesVault(kind)) return null;
  return CANVAS_WRITE_KINDS.has(kind) ? "canvas" : "all";
}

export async function runDataRequest(
  request: DataRequest,
  notify: (scope?: "canvas") => void,
): Promise<DataResponse> {
  const response = await handleDataRequest(request);
  if (!response.ok) return response;
  const scope = writeScope(request.kind);
  if (scope === "canvas") notify("canvas");
  else if (scope === "all") notify();
  return response;
}
