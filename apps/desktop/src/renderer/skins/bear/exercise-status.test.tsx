import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Exercise } from "./slots.js";
import { exerciseStrings } from "../../core/exercise/strings.js";

afterEach(cleanup);

function renderExercise(status: "open" | "right", onOpen = vi.fn()): void {
  render(
    <Exercise
      title="检验题"
      body="当 a>0 时开口朝上？"
      nodes={[{ kind: "markdown", markdown: "当 a>0 时开口朝上？" }]}
      renderContent={(node) => <span>{node.kind === "markdown" ? node.markdown : null}</span>}
      index={1}
      status={status}
      onOpen={onOpen}
    />,
  );
}

describe("Bear Exercise status row", () => {
  it("shows 没答 · 去回答 and opens the panel", () => {
    const onOpen = vi.fn();
    renderExercise("open", onOpen);
    expect(screen.getByText(exerciseStrings.status.open)).toBeTruthy();
    expect(screen.getByText(exerciseStrings.goAnswer)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: exerciseStrings.goAnswer }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("shows 对 · 看批改 once graded", () => {
    renderExercise("right");
    expect(screen.getByText(exerciseStrings.status.right)).toBeTruthy();
    expect(screen.getByRole("button", { name: exerciseStrings.viewGrading })).toBeTruthy();
  });
});
