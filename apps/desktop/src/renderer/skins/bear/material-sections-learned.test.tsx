import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MaterialSection } from "@shared/material.js";
import { buildConceptNode } from "@shared/canvas-concept.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { MaterialSections } from "./material-sections.js";

afterEach(cleanup);

const sections: MaterialSection[] = [
  { id: "s1", level: 1, title: "§1.1", from: 1, to: 10 },
  { id: "s2", level: 1, title: "§1.2", from: 11, to: 20 },
];

function concept(id: string, section: string, sectionLabel = section) {
  return buildConceptNode({
    id,
    x: 0,
    y: 0,
    path: `wiki/knowledge/concepts/demo/${id}.md`,
    title: id,
    summary: "",
    course: "demo",
    chapter: "Ch1",
    section: sectionLabel,
    pages: null,
    lesson: null,
    lessonDate: null,
    material: "m1",
    sections: [section],
  });
}

function renderSections(
  progress = {},
  concepts = new Map([["s1", concept("k1", "s1")]]),
  list: readonly MaterialSection[] = sections,
) {
  const onTeach = vi.fn();
  const onShowConcept = vi.fn();
  const rendered = render(
    <MaterialSections
      sections={list}
      format="pdf"
      canvasId="c1"
      materialId="m1"
      progress={progress}
      onTeach={onTeach}
      onShow={vi.fn()}
      tones={new Map([["s1", 1], ["s2", 2]])}
      concepts={concepts}
      onShowConcept={onShowConcept}
    />,
  );
  return { ...rendered, onTeach, onShowConcept };
}

describe("MaterialSections learned concept", () => {
  it("shows 学过 on a section with a concept card, moves to it, and keeps 讲这节 clickable", () => {
    const { onTeach, onShowConcept } = renderSections();
    const row = screen.getByText("§1.1").closest(".bear-mat-sec")!;
    expect(row.textContent).toContain(conceptStrings.learned);
    fireEvent.click(screen.getByRole("button", { name: conceptStrings.learned }));
    expect(onShowConcept).toHaveBeenCalledWith("k1");
    const teach = row.querySelector<HTMLButtonElement>(".bear-mat-act--hover")!;
    fireEvent.click(teach);
    expect(onTeach).toHaveBeenCalledWith("s1");
    expect(screen.getByText("§1.2").closest(".bear-mat-sec")?.textContent).not.toContain(conceptStrings.learned);
  });

  it("shows 讲过 when both lesson cards and a concept card exist", () => {
    renderSections({ s1: { status: "done", lastCardId: "c1", done: true, total: 1 } });
    const row = screen.getByText("§1.1").closest(".bear-mat-sec")!;
    expect(row.textContent).toContain(canvasStrings.teachDone);
    expect(row.textContent).not.toContain(conceptStrings.learned);
  });

  it("shows 学过 on §1.6 in a real-shape 169-section catalog", () => {
    const first: MaterialSection[] = [
      { id: "s1", level: 1, title: "Concepts, Techniques, and Models of Computer Programming", from: 1, to: 7 },
      { id: "s2", level: 2, title: "Cover", from: 1, to: 7 },
      { id: "s3", level: 1, title: "Table of Contents", from: 8, to: 13 },
      { id: "s4", level: 1, title: "Preface", from: 14, to: 29 },
      { id: "s5", level: 1, title: "Running the Example Programs", from: 30, to: 31 },
      { id: "s6", level: 1, title: "1 Introduction to Programming Concepts", from: 32, to: 57 },
      { id: "s7", level: 2, title: "1.1 A calculator", from: 32, to: 32 },
      { id: "s8", level: 2, title: "1.2 Variables", from: 33, to: 33 },
      { id: "s9", level: 2, title: "1.3 Functions", from: 33, to: 34 },
      { id: "s10", level: 2, title: "1.4 Lists", from: 35, to: 37 },
      { id: "s11", level: 2, title: "1.5 Functions over lists", from: 38, to: 39 },
      { id: "s12", level: 2, title: "1.6 Correctness", from: 40, to: 40 },
      { id: "s13", level: 2, title: "1.7 Complexity", from: 41, to: 41 },
      { id: "s14", level: 2, title: "1.8 Lazy evaluation", from: 42, to: 43 },
      { id: "s15", level: 2, title: "1.9 Higher-order programming", from: 44, to: 44 },
      { id: "s16", level: 2, title: "1.10 Concurrency", from: 45, to: 45 },
      { id: "s17", level: 2, title: "1.11 Data.ow", from: 46, to: 46 },
      { id: "s18", level: 2, title: "1.12 Explicit state", from: 47, to: 47 },
      { id: "s19", level: 2, title: "1.13 Objects", from: 48, to: 48 },
      { id: "s20", level: 2, title: "1.14 Classes", from: 49, to: 50 },
      { id: "s21", level: 2, title: "1.15 Nondeterminismand time", from: 51, to: 51 },
      { id: "s22", level: 2, title: "1.16 Atomicity", from: 52, to: 52 },
      { id: "s23", level: 2, title: "1.17 Where do we go from here?", from: 53, to: 53 },
      { id: "s24", level: 2, title: "1.18 Exercises", from: 54, to: 57 },
    ];
    const rest: MaterialSection[] = Array.from({ length: 169 - first.length }, (_, index) => {
      const n = first.length + index + 1;
      return {
        id: `s${n}`,
        level: index % 3 === 0 ? 1 : index % 3 === 1 ? 2 : 3,
        title: `Section ${n}`,
        from: n,
        to: n + 1,
      };
    });
    const list = [...first, ...rest];
    expect(list).toHaveLength(169);
    const concepts = new Map([
      ["s12", concept("k12", "s12", "§1.6")],
      ["s13", concept("k13", "s13", "§1.7")],
    ]);
    const { onShowConcept } = renderSections({}, concepts, list);
    const parent = screen.getByText("1 Introduction to Programming Concepts").closest(".bear-mat-sec")!;
    fireEvent.click(parent.querySelector(".bear-mat-tri")!);
    const row = screen.getByText("1.6 Correctness").closest(".bear-mat-sec")!;
    expect(row.textContent).toContain(conceptStrings.learned);
    fireEvent.click(row.querySelector<HTMLButtonElement>(".bear-mat-act--status")!);
    expect(onShowConcept).toHaveBeenCalledWith("k12");
  });

  it("does not show 学过 or 讲这节 on a non-body section already stored as learned", () => {
    const list: MaterialSection[] = [
      { id: "s0", level: 1, title: "Preface", from: 13, to: 23 },
      ...sections,
    ];
    const concepts = new Map([
      ["s0", concept("k0", "s0", "Preface")],
      ["s1", concept("k1", "s1")],
    ]);
    renderSections({}, concepts, list);
    const preface = screen.getByText("Preface").closest(".bear-mat-sec")!;
    expect(preface.textContent).not.toContain(conceptStrings.learned);
    expect(preface.querySelector(".bear-mat-act--hover")).toBeNull();
    expect(preface.querySelector("button")).toBeNull();
    const body = screen.getByText("§1.1").closest(".bear-mat-sec")!;
    expect(body.textContent).toContain(conceptStrings.learned);
    expect(body.querySelector(".bear-mat-act--hover")).not.toBeNull();
  });

  it("keeps 讲过 on a non-body section that already has lesson cards", () => {
    const list: MaterialSection[] = [
      { id: "s0", level: 1, title: "Preface", from: 13, to: 23 },
      ...sections,
    ];
    const concepts = new Map([["s0", concept("k0", "s0", "Preface")]]);
    renderSections(
      { s0: { status: "done", lastCardId: "c1", done: true, total: 1 } },
      concepts,
      list,
    );
    const preface = screen.getByText("Preface").closest(".bear-mat-sec")!;
    expect(preface.textContent).toContain(canvasStrings.teachDone);
    expect(preface.textContent).not.toContain(conceptStrings.learned);
  });
});
