import type { DataRequest, DataResponse } from "../../shared/data-protocol.js";
import { handleDataRequest } from "./handler.js";

const VAULT_WRITE_KINDS: ReadonlySet<DataRequest["kind"]> = new Set<DataRequest["kind"]>([
  "calendar.write",
  "canvas.addMaterial",
  "canvas.create",
  "canvas.patch",
  "canvas.restore",
  "canvas.trash",
  "cards.add",
  "cards.sync",
  "course.afterDone",
  "course.compactApply",
  "course.end",
  "course.resume",
  "course.stop",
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
  "shelf.cards",
  "shelf.digestSeen",
  "shelf.done",
  "shelf.draftAccept",
  "shelf.draftDrop",
  "shelf.extract",
  "shelf.mode",
]);

export function writesVault(kind: DataRequest["kind"]): boolean {
  return VAULT_WRITE_KINDS.has(kind);
}

export async function runDataRequest(request: DataRequest, notify: () => void): Promise<DataResponse> {
  const response = await handleDataRequest(request);
  if (response.ok && writesVault(request.kind)) notify();
  return response;
}
