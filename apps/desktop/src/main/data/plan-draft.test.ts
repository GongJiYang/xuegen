// @vitest-environment node
// `planDraftArgs` maps each 课程草稿 request to its plan-draft.mjs argument list.
import { describe, expect, it } from "vitest";
import { planDraftArgs } from "./plan-draft.js";

describe("planDraftArgs", () => {
  const vault = "/vault";

  it("plan.drafts lists every draft", () => {
    expect(planDraftArgs(vault, { kind: "plan.drafts", today: "2026-11-30" })).toEqual([
      "list",
      vault,
      "--today",
      "2026-11-30",
      "--json",
    ]);
  });

  it("plan.draftAccept passes the slug, --place route, and today", () => {
    expect(
      planDraftArgs(vault, { kind: "plan.draftAccept", slug: "mom", today: "2026-11-30" }),
    ).toEqual(["accept", vault, "mom", "--place", "route", "--today", "2026-11-30", "--json"]);
  });

  it("plan.draftDrop deletes the draft", () => {
    expect(planDraftArgs(vault, { kind: "plan.draftDrop", slug: "mom" })).toEqual([
      "drop",
      vault,
      "mom",
      "--json",
    ]);
  });
});
