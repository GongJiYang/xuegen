import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { compactStrings } from "../../core/course-compact/strings.js";
import type { CompactDialogView } from "../../core/course-compact/use-compact-preview.js";
import type { CompactSectionView } from "../../core/course-compact/view.js";
import { CompactDialog } from "./compact-dialog.js";

afterEach(cleanup);

function section(overrides: Partial<CompactSectionView> = {}): CompactSectionView {
  return {
    slug: "ctm",
    title: "CTM",
    rows: [
      { id: "D7", content: "第 7 课", before: "12-14 周一", after: "12-09 周三" },
      { id: "D8", content: "第 8 课", before: "12-16 周三", after: "12-11 周五" },
      { id: "D9", content: "第 9 课", before: "12-21 周一", after: "12-14 周一" },
    ],
    folded: null,
    tail: [],
    end: compactStrings.end("01-11", "01-06"),
    keepDates: false,
    keepLabel: compactStrings.keep,
    changed: true,
    ...overrides,
  };
}

function view(overrides: Partial<CompactDialogView> = {}): CompactDialogView {
  return {
    sections: [section()],
    nothing: false,
    pending: false,
    error: null,
    onKeepDates: vi.fn(),
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
}

describe("CompactDialog", () => {
  it("shows the title, the three columns, each row and the end line", () => {
    render(<CompactDialog view={view()} />);

    expect(screen.getByText(compactStrings.title)).toBeTruthy();
    expect(screen.getByText(compactStrings.colLesson)).toBeTruthy();
    expect(screen.getByText(compactStrings.colBefore)).toBeTruthy();
    expect(screen.getByText(compactStrings.colAfter)).toBeTruthy();

    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(4);
    expect(screen.getByText(/D7/)).toBeTruthy();
    expect(screen.getByText("12-09 周三").tagName).toBe("B");
    expect(screen.getByText(compactStrings.end("01-11", "01-06"))).toBeTruthy();
    expect((screen.getByRole("radio", { name: compactStrings.forward }) as HTMLInputElement).checked).toBe(true);
  });

  it("folds a long section into one full-width row", () => {
    const folded = compactStrings.folded("D9", "D14");
    render(
      <CompactDialog
        view={view({
          sections: [
            section({
              rows: section().rows.slice(0, 2),
              folded,
              tail: [{ id: "D15", content: "第 15 课", before: "01-11 周一", after: "01-06 周三" }],
            }),
          ],
        })}
      />,
    );

    const cell = screen.getByText(folded).closest("td");
    expect(cell?.getAttribute("colspan")).toBe("3");
    expect(screen.getAllByRole("row")).toHaveLength(5);
  });

  it("heads each section with its course title only when there are two", () => {
    const { rerender } = render(<CompactDialog view={view()} />);
    expect(document.querySelectorAll(".bear-cmp-course")).toHaveLength(0);

    rerender(
      <CompactDialog
        view={view({
          sections: [section(), section({ slug: "math", title: "数学" })],
        })}
      />,
    );
    const headings = document.querySelectorAll(".bear-cmp-course");
    expect(headings).toHaveLength(2);
    expect(headings[0]?.textContent).toBe("CTM");
    expect(headings[1]?.textContent).toBe("数学");
  });

  it("replaces the table with the keep note when keepDates is true", () => {
    const keepLabel = compactStrings.keepFreed("12-14");
    render(<CompactDialog view={view({ sections: [section({ keepDates: true, keepLabel, end: null })] })} />);

    expect(screen.getByText(compactStrings.keepNote)).toBeTruthy();
    expect((screen.getByRole("radio", { name: keepLabel }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("radio", { name: compactStrings.forward }) as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByText(compactStrings.end("01-11", "01-06"))).toBeNull();
  });

  it("calls onKeepDates, onConfirm and onCancel from their controls", async () => {
    const onKeepDates = vi.fn();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<CompactDialog view={view({ onKeepDates, onConfirm, onCancel })} />);

    await userEvent.click(screen.getByRole("radio", { name: compactStrings.keep }));
    expect(onKeepDates).toHaveBeenCalledWith("ctm", true);

    await userEvent.click(screen.getByRole("button", { name: compactStrings.confirm }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: compactStrings.cancel }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("disables the controls while pending", () => {
    render(<CompactDialog view={view({ pending: true })} />);

    const confirm = screen.getByRole("button", { name: compactStrings.applying }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect((screen.getByRole("radio", { name: compactStrings.forward }) as HTMLInputElement).disabled).toBe(true);
  });

  it("shows only 知道了 when there is nothing to move", async () => {
    const onConfirm = vi.fn();
    render(<CompactDialog view={view({ nothing: true, sections: [], onConfirm })} />);

    expect(screen.getByText(compactStrings.nothing)).toBeTruthy();
    expect(screen.queryByRole("button", { name: compactStrings.cancel })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: compactStrings.ok }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("shows the error as a status line", () => {
    render(<CompactDialog view={view({ error: "没改成：权限不够" })} />);
    expect(screen.getByRole("status").textContent).toBe("没改成：权限不够");
  });
});
