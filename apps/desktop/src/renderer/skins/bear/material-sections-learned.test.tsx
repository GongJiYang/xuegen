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

function concept(id: string, section: string) {
  return buildConceptNode({
    id,
    x: 0,
    y: 0,
    path: `wiki/knowledge/concepts/demo/${id}.md`,
    title: id,
    summary: "",
    course: "demo",
    chapter: "Ch1",
    section,
    pages: null,
    lesson: null,
    lessonDate: null,
    material: "m1",
    sections: [section],
  });
}

function renderSections(progress = {}, concepts = new Map([["s1", concept("k1", "s1")]])) {
  const onTeach = vi.fn();
  const onShowConcept = vi.fn();
  const rendered = render(
    <MaterialSections
      sections={sections}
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
});
