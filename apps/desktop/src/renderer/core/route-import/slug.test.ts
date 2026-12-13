import { describe, expect, it } from "vitest";
import { isPlanFile, newRouteSlug } from "./slug.js";

describe("newRouteSlug", () => {
  it("uses the date without dashes", () => {
    expect(newRouteSlug("2026-12-13", [])).toBe("route-20261213");
  });

  it("adds -2 when the plain name is taken", () => {
    expect(newRouteSlug("2026-12-13", ["route-20261213"])).toBe("route-20261213-2");
  });

  it("keeps counting past -2", () => {
    expect(newRouteSlug("2026-12-13", ["route-20261213", "route-20261213-2"])).toBe("route-20261213-3");
  });
});

describe("isPlanFile", () => {
  it("accepts the plan extensions whatever the case", () => {
    expect(isPlanFile("A.PDF")).toBe(true);
    expect(isPlanFile("plan.md")).toBe(true);
    expect(isPlanFile("plan.markdown")).toBe(true);
    expect(isPlanFile("plan.txt")).toBe(true);
  });

  it("rejects other extensions and names without one", () => {
    expect(isPlanFile("plan.docx")).toBe(false);
    expect(isPlanFile("noext")).toBe(false);
  });
});
