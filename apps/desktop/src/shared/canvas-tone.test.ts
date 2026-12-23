import { describe, expect, it } from "vitest";
import { nextSectionTone, sectionReleaseTone, sectionToneMap } from "./canvas-tone.js";

const sections = [
  { id: "s1" },
  { id: "s2" },
  { id: "s3" },
  { id: "s4" },
  { id: "s5" },
];

describe("canvas section tones", () => {
  it("cycles series 1..4 in first-taught order when tone is missing", () => {
    const teach = {
      s2: { status: "teaching", plan: [], cards: [] },
      s1: { status: "done", plan: [], cards: [] },
      s4: { status: "done", plan: [], cards: [] },
      s3: { status: "done", plan: [], cards: [] },
      s5: { status: "teaching", plan: [], cards: [] },
    };
    const tones = sectionToneMap(sections, teach);
    expect(tones.get("s2")).toBe(1);
    expect(tones.get("s1")).toBe(2);
    expect(tones.get("s4")).toBe(3);
    expect(tones.get("s3")).toBe(4);
    expect(tones.get("s5")).toBe(1);
  });

  it("keeps stored tones and does not shift other sections after one is deleted", () => {
    const teach = {
      s1: { status: "done", plan: [], cards: [], tone: 1 },
      s2: { status: "done", plan: [], cards: [], tone: 2 },
      s3: { status: "done", plan: [], cards: [], tone: 3 },
    };
    const removed = {
      s1: teach.s1,
      s3: teach.s3,
    };
    const tones = sectionToneMap([sections[0]!, sections[2]!], removed);
    expect(tones.get("s1")).toBe(1);
    expect(tones.get("s3")).toBe(3);
    expect(tones.has("s2")).toBe(false);
  });

  it("fills a missing tone for an existing section by its first-taught position", () => {
    const teach = {
      s1: { status: "teaching", plan: [], cards: ["c1"] },
      s2: { status: "teaching", plan: [], cards: ["c2"], tone: 2 },
    };
    expect(sectionReleaseTone(teach, "s1")).toBe(1);
    expect(sectionReleaseTone(teach, "s2")).toBe(2);
    expect(sectionReleaseTone(teach, "s3")).toBe(3);
  });

  it("assigns the next tone continuing after existing tones", () => {
    expect(nextSectionTone({})).toBe(1);
    expect(nextSectionTone({ s1: { status: "done", plan: [], cards: [], tone: 1 } })).toBe(2);
    expect(nextSectionTone({ s1: { status: "done", plan: [], cards: [], tone: 4 } })).toBe(1);
    expect(
      nextSectionTone({
        s1: { status: "done", plan: [], cards: [], tone: 1 },
        s3: { status: "done", plan: [], cards: [], tone: 3 },
      }),
    ).toBe(4);
  });
});
