import type { PlanDraftRequest } from "../../shared/plan-draft.js";

/** `plan-draft.mjs` arguments for the 课程草稿 requests. */
export function planDraftArgs(vault: string, request: PlanDraftRequest): string[] {
  switch (request.kind) {
    case "plan.drafts":
      return ["list", vault, "--today", request.today, "--json"];
    case "plan.draftAccept":
      return ["accept", vault, request.slug, "--place", "route", "--today", request.today, "--json"];
    case "plan.draftDrop":
      return ["drop", vault, request.slug, "--json"];
  }
}
