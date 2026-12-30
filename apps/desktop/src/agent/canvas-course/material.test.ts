import { describe, expect, it } from "vitest";
import type { MaterialSection } from "../../shared/material.js";
import { attachMaterialSections } from "./material.js";
import type { CourseCard } from "./select.js";

function card(overrides: Partial<CourseCard> = {}): CourseCard {
  return {
    path: "wiki/knowledge/concepts/discrete/collection.md",
    title: "前三章背诵合集",
    summary: "定义",
    course: "discrete",
    chapter: null,
    section: null,
    pages: "pp.1–159",
    lesson: "D1",
    lessonDate: "2026-12-01",
    sectionLabels: [],
    ...overrides,
  };
}

const CATALOG: MaterialSection[] = [
  { id: "title", level: 1, title: "Title Page", from: 1, to: 1 },
  { id: "copyright", level: 1, title: "Copyright Page", from: 2, to: 2 },
  { id: "contents", level: 1, title: "Contents", from: 5, to: 12 },
  { id: "preface", level: 1, title: "Preface", from: 13, to: 23 },
  { id: "s11", level: 2, title: "§1.1 Logic", from: 24, to: 36 },
  { id: "s34", level: 2, title: "§3.4 Relations", from: 169, to: 182 },
  { id: "s41", level: 2, title: "§4.1 Graphs", from: 183, to: 199 },
];

describe("attachMaterialSections page matching", () => {
  it("converts printed concept pages to PDF pages before matching body sections", () => {
    const attached = attachMaterialSections([card()], "m1", CATALOG, 23);
    expect(attached[0]?.sections).toEqual(["s11", "s34"]);
  });

  it("uses offset 0 when page_offset is written as 0", () => {
    const attached = attachMaterialSections([card()], "m1", CATALOG, 0);
    expect(attached[0]?.sections).toEqual(["s11"]);
  });

  it("does not match by pages when page_offset is missing", () => {
    const attached = attachMaterialSections([card()], "m1", CATALOG, undefined);
    expect(attached[0]?.sections).toBeUndefined();
  });

  it("needs at least half of the shorter range to overlap", () => {
    const sections: MaterialSection[] = [
      { id: "prev", level: 2, title: "Review", from: 270, to: 281 },
      { id: "s51", level: 2, title: "§5.1 Continuation", from: 281, to: 297 },
    ];
    const attached = attachMaterialSections(
      [card({ pages: "pp.258–274" })],
      "m1",
      sections,
      23,
    );
    expect(attached[0]?.sections).toEqual(["s51"]);
  });

  it("matches when overlap is exactly half of the shorter range", () => {
    const sections: MaterialSection[] = [
      { id: "half", level: 2, title: "Half", from: 6, to: 15 },
    ];
    const attached = attachMaterialSections(
      [card({ pages: "pp.1–10" })],
      "m1",
      sections,
      0,
    );
    expect(attached[0]?.sections).toEqual(["half"]);
  });

  it("keeps matching by section number when the card has a section number", () => {
    const sections: MaterialSection[] = [
      { id: "s22", level: 2, title: "2.2 Orbit", from: 300, to: 310 },
      { id: "s31", level: 2, title: "3.1 Ray", from: 320, to: 330 },
    ];
    const attached = attachMaterialSections(
      [card({ sectionLabels: ["§2.2"], pages: "pp.1–159" })],
      "m1",
      sections,
      23,
    );
    expect(attached[0]?.sections).toEqual(["s22"]);
  });

  it("never matches non-body sections even when pages overlap", () => {
    const sections: MaterialSection[] = [
      { id: "contents", level: 1, title: "Contents", from: 24, to: 36 },
      { id: "s11", level: 1, title: "§1.1 Logic", from: 24, to: 36 },
    ];
    const attached = attachMaterialSections([card()], "m1", sections, 23);
    expect(attached[0]?.sections).toEqual(["s11"]);
  });
});
