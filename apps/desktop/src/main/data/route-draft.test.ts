// @vitest-environment node
import { describe, expect, it } from "vitest";
import { routeDraftArgs } from "./route-draft.js";

describe("routeDraftArgs", () => {
  const vault = "/vault";
  const today = "2026-12-10";

  it("route.drafts lists every route draft", () => {
    expect(routeDraftArgs(vault, { kind: "route.drafts" })).toEqual(["list", vault, "--json"]);
  });

  it("route.show passes the slug and today", () => {
    expect(routeDraftArgs(vault, { kind: "route.show", slug: "current-route", today })).toEqual([
      "show",
      vault,
      "current-route",
      "--today",
      today,
      "--json",
    ]);
  });

  it("route.candidates passes the subject", () => {
    expect(routeDraftArgs(vault, { kind: "route.candidates", subject: "离散" })).toEqual([
      "candidates",
      vault,
      "--subject",
      "离散",
      "--json",
    ]);
  });

  it("route.fromRoute builds from the route page", () => {
    expect(routeDraftArgs(vault, { kind: "route.fromRoute", slug: "current-route" })).toEqual([
      "from-route",
      vault,
      "--slug",
      "current-route",
      "--json",
    ]);
  });

  it("route.setMaterial takes a shelf book with practice and lessons", () => {
    expect(
      routeDraftArgs(vault, {
        kind: "route.setMaterial",
        slug: "current-route",
        material: {
          subject: "离散",
          title: "离散数学及其应用",
          shelf: "discrete-math-epp",
          ref: null,
          practice: "book",
          lessons: 24,
        },
      }),
    ).toEqual([
      "set-material",
      vault,
      "current-route",
      "--subject",
      "离散",
      "--title",
      "离散数学及其应用",
      "--shelf",
      "discrete-math-epp",
      "--practice",
      "book",
      "--lessons",
      "24",
      "--json",
    ]);
  });

  it("route.setMaterial takes a vault ref without practice or lessons", () => {
    expect(
      routeDraftArgs(vault, {
        kind: "route.setMaterial",
        slug: "current-route",
        material: {
          subject: "离散",
          title: "离散数学及其应用",
          shelf: null,
          ref: "raw/books/epp.pdf",
          practice: null,
          lessons: null,
        },
      }),
    ).toEqual([
      "set-material",
      vault,
      "current-route",
      "--subject",
      "离散",
      "--title",
      "离散数学及其应用",
      "--ref",
      "raw/books/epp.pdf",
      "--json",
    ]);
  });

  it("route.setShape passes the recovery weeks", () => {
    expect(
      routeDraftArgs(vault, {
        kind: "route.setShape",
        slug: "current-route",
        shape: { cycleWeeks: 7, deepPerWeek: 4, recovery: { every: 2, weeks: 1 } },
      }),
    ).toEqual([
      "set-shape",
      vault,
      "current-route",
      "--cycle-weeks",
      "7",
      "--deep-per-week",
      "4",
      "--recovery-every",
      "2",
      "--recovery-weeks",
      "1",
      "--json",
    ]);
  });

  it("route.setShape turns recovery off when it is null", () => {
    expect(
      routeDraftArgs(vault, {
        kind: "route.setShape",
        slug: "current-route",
        shape: { cycleWeeks: 8, deepPerWeek: 6, recovery: null },
      }),
    ).toEqual([
      "set-shape",
      vault,
      "current-route",
      "--cycle-weeks",
      "8",
      "--deep-per-week",
      "6",
      "--no-recovery",
      "--json",
    ]);
  });

  it("route.unsetMaterial passes the subject", () => {
    expect(
      routeDraftArgs(vault, { kind: "route.unsetMaterial", slug: "current-route", subject: "离散" }),
    ).toEqual(["unset-material", vault, "current-route", "--subject", "离散", "--json"]);
  });

  it("route.accept writes the route page", () => {
    expect(routeDraftArgs(vault, { kind: "route.accept", slug: "current-route", today })).toEqual([
      "accept",
      vault,
      "current-route",
      "--today",
      today,
      "--json",
    ]);
  });

  it("route.drop deletes the draft", () => {
    expect(routeDraftArgs(vault, { kind: "route.drop", slug: "current-route" })).toEqual([
      "drop",
      vault,
      "current-route",
      "--json",
    ]);
  });
});
