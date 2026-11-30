// @vitest-environment node
// `shelfPacingArgs` maps each 书房排书 request to its bookshelf.mjs argument list.
import { describe, expect, it } from "vitest";
import { shelfPacingArgs } from "./shelf-pacing.js";

describe("shelfPacingArgs", () => {
  const vault = "/vault";

  it("shelf.week without --from", () => {
    expect(shelfPacingArgs(vault, { kind: "shelf.week", today: "2026-11-30" })).toEqual([
      "week",
      vault,
      "--today",
      "2026-11-30",
      "--json",
    ]);
  });

  it("shelf.week with --from", () => {
    expect(
      shelfPacingArgs(vault, { kind: "shelf.week", today: "2026-11-30", from: "2026-12-07" }),
    ).toEqual(["week", vault, "--today", "2026-11-30", "--json", "--from", "2026-12-07"]);
  });

  it("shelf.drafts lists every draft", () => {
    expect(shelfPacingArgs(vault, { kind: "shelf.drafts", today: "2026-11-30" })).toEqual([
      "draft",
      "list",
      vault,
      "--today",
      "2026-11-30",
      "--json",
    ]);
  });

  it("shelf.draftAccept passes the slug and chosen option", () => {
    expect(
      shelfPacingArgs(vault, { kind: "shelf.draftAccept", slug: "mom", option: "queue", today: "2026-11-30" }),
    ).toEqual([
      "draft",
      "accept",
      vault,
      "mom",
      "--option",
      "queue",
      "--today",
      "2026-11-30",
      "--json",
    ]);
  });

  it("shelf.draftDrop deletes the draft", () => {
    expect(
      shelfPacingArgs(vault, { kind: "shelf.draftDrop", slug: "mom", today: "2026-11-30" }),
    ).toEqual(["draft", "drop", vault, "mom", "--today", "2026-11-30", "--json"]);
  });
});
