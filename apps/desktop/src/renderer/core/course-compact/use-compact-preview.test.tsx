import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import type { CourseCompactResult } from "@shared/course-compact.js";
import { useCompactPreview, type CompactPreview } from "./use-compact-preview.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

function result(moves: CourseCompactResult["moves"], overrides: Partial<CourseCompactResult> = {}): CourseCompactResult {
  return {
    ok: true,
    today: "2026-11-17",
    keepDates: false,
    moves,
    endBefore: "2027-01-11",
    endAfter: "2027-01-06",
    freed: [],
    rows: moves.map((move) => ({
      id: move.id,
      date: move.to,
      kind: "new",
      content: `${move.id} 内容`,
      material: "—",
      doneWhen: "—",
    })),
    written: false,
    next: null,
    ...overrides,
  };
}

const THREE = [
  { id: "D7", from: "2026-12-14", to: "2026-12-09" },
  { id: "D8", from: "2026-12-16", to: "2026-12-11" },
  { id: "D9", from: "2026-12-21", to: "2026-12-14" },
];

let current: CompactPreview | null = null;

function Harness({ onApplied }: { onApplied: () => void }) {
  const preview = useCompactPreview(onApplied);
  useEffect(() => {
    current = preview;
  });
  return null;
}

beforeEach(() => {
  current = null;
  clientMock.data.mockReset();
  clientMock.data.mockResolvedValue({ ok: true, data: result(THREE) });
});

describe("useCompactPreview", () => {
  it("opens a dialog with one changed section per previewed course", async () => {
    render(<Harness onApplied={() => undefined} />);
    act(() => current?.open([{ slug: "discrete-math", title: "离散数学" }]));
    await waitFor(() => expect(current?.dialog).not.toBeNull());
    expect(current?.dialog?.sections).toHaveLength(1);
    expect(current?.dialog?.nothing).toBe(false);
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "course.compactPreview",
      slug: "discrete-math",
      today: expect.any(String),
    });
  });

  it("opens a nothing dialog when there is nothing to move and closing sends no apply", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: result([]) });
    render(<Harness onApplied={() => undefined} />);
    act(() => current?.open([{ slug: "discrete-math", title: "离散数学" }]));
    await waitFor(() => expect(current?.dialog?.nothing).toBe(true));
    act(() => current?.dialog?.onConfirm());
    await waitFor(() => expect(current?.dialog).toBeNull());
    expect(clientMock.data).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "course.compactApply" }));
  });

  it("re-previews with keepDates and marks the section", async () => {
    render(<Harness onApplied={() => undefined} />);
    act(() => current?.open([{ slug: "discrete-math", title: "离散数学" }]));
    await waitFor(() => expect(current?.dialog?.sections).toHaveLength(1));
    clientMock.data.mockResolvedValue({ ok: true, data: result([], { keepDates: true, freed: ["2026-12-09"] }) });
    act(() => current?.dialog?.onKeepDates("discrete-math", true));
    await waitFor(() => expect(current?.dialog?.sections[0]?.keepDates).toBe(true));
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "course.compactPreview",
      slug: "discrete-math",
      today: expect.any(String),
      keepDates: true,
    });
  });

  it("applies each section and closes on success", async () => {
    const onApplied = vi.fn();
    clientMock.data.mockImplementation((request: { kind: string }) =>
      Promise.resolve({ ok: true, data: result(request.kind === "course.compactApply" ? [] : THREE) }),
    );
    render(<Harness onApplied={onApplied} />);
    act(() => current?.open([{ slug: "discrete-math", title: "离散数学" }]));
    await waitFor(() => expect(current?.dialog?.sections).toHaveLength(1));
    act(() => current?.dialog?.onConfirm());
    await waitFor(() => expect(current?.dialog).toBeNull());
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "course.compactApply",
      slug: "discrete-math",
      today: expect.any(String),
      keepDates: false,
    });
    expect(onApplied).toHaveBeenCalledTimes(1);
  });

  it("keeps the dialog open and reports the error when apply fails", async () => {
    const onApplied = vi.fn();
    clientMock.data.mockImplementation((request: { kind: string }) =>
      Promise.resolve(
        request.kind === "course.compactApply"
          ? { ok: false, error: "x", code: "script-failed" }
          : { ok: true, data: result(THREE) },
      ),
    );
    render(<Harness onApplied={onApplied} />);
    act(() => current?.open([{ slug: "discrete-math", title: "离散数学" }]));
    await waitFor(() => expect(current?.dialog?.sections).toHaveLength(1));
    act(() => current?.dialog?.onConfirm());
    await waitFor(() => expect(current?.dialog?.error).toBe("没改成：x"));
    expect(current?.dialog).not.toBeNull();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it("keeps only the courses that have something to move", async () => {
    clientMock.data.mockImplementation((request: { slug: string }) =>
      Promise.resolve({ ok: true, data: request.slug === "ctm" ? result([]) : result(THREE) }),
    );
    render(<Harness onApplied={() => undefined} />);
    act(() =>
      current?.open([
        { slug: "discrete-math", title: "离散数学" },
        { slug: "ctm", title: "计算理论" },
      ]),
    );
    await waitFor(() => expect(current?.dialog).not.toBeNull());
    expect(current?.dialog?.sections).toHaveLength(1);
    expect(current?.dialog?.sections[0]?.slug).toBe("discrete-math");
  });

  it("sends only one apply when confirm is double clicked", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) =>
      Promise.resolve({ ok: true, data: result(request.kind === "course.compactApply" ? [] : THREE) }),
    );
    render(<Harness onApplied={() => undefined} />);
    act(() => current?.open([{ slug: "discrete-math", title: "离散数学" }]));
    await waitFor(() => expect(current?.dialog?.sections).toHaveLength(1));
    act(() => {
      current?.dialog?.onConfirm();
      current?.dialog?.onConfirm();
    });
    await waitFor(() => expect(current?.dialog).toBeNull());
    expect(clientMock.data.mock.calls.filter(([request]) => request.kind === "course.compactApply")).toHaveLength(1);
  });
});
