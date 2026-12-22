import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DayEditor } from "./day-editor.js";

afterEach(cleanup);

describe("Bear DayEditor", () => {
  it("uses the shared dialog and overlay classes", () => {
    const { container } = render(
      <DayEditor
        date="2026-11-05"
        title="11月5日 周四"
        initialText=""
        savePath="2026-11-05"
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.classList.contains("bear-dlg")).toBe(true);
    expect(dialog.classList.contains("bear-daydlg")).toBe(true);
    const scrim = container.firstElementChild as HTMLElement;
    expect(scrim.classList.contains("bear-dlg-overlay")).toBe(true);
    expect(scrim.classList.contains("bear-daydlg-scrim")).toBe(true);
  });

  it("cancels on Escape and on a scrim click, but not on a click inside the dialog", () => {
    const onCancel = vi.fn();
    const { container } = render(
      <DayEditor
        date="2026-11-05"
        title="11月5日 周四"
        initialText=""
        savePath="2026-11-05"
        onSave={vi.fn()}
        onCancel={onCancel}
      />,
    );
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("dialog"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(container.firstElementChild as HTMLElement);
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
