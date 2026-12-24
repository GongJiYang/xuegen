import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SubjectOutlineView } from "../../core/subject/outline-view.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { setTodayOverride } from "../../core/today.js";
import { SubjectPage } from "./subject-page.js";

const outlineMock = vi.hoisted(() => ({ useSubjectOutline: vi.fn() }));
const domainMock = vi.hoisted(() => ({ useDomain: vi.fn() }));
const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../../core/subject/use-subject-outline.js", () => outlineMock);
vi.mock("../../core/board/use-domain.js", () => domainMock);
vi.mock("../../core/client.js", () => ({ data: clientMock.data }));

function view(): SubjectOutlineView {
  return {
    title: "离散数学",
    courses: [
      {
        slug: "demo",
        title: "演示课",
        book: "book",
        bookTitle: "书",
        short: "演示",
        summary: "",
        next: null,
        skips: [],
        chapters: [],
      },
    ],
    concepts: [],
  };
}

function renderPage(extra: Partial<Parameters<typeof SubjectPage>[0]> = {}) {
  const onOpenCanvas = vi.fn();
  const onCanvasPlaced = vi.fn();
  const rendered = render(
    <SubjectPage
      subjectId="demo-subject"
      title="离散数学"
      onAsk={vi.fn()}
      askSessions={[]}
      onPickSession={vi.fn()}
      onContinue={vi.fn()}
      onOpenShelf={vi.fn()}
      onLectureNotes={vi.fn()}
      onOpenCanvas={onOpenCanvas}
      onCanvasPlaced={onCanvasPlaced}
      renderMarkdown={(markdown) => <div>{markdown}</div>}
      {...extra}
    />,
  );
  return { ...rendered, onOpenCanvas, onCanvasPlaced };
}

beforeEach(() => {
  setTodayOverride("2026-11-17");
  outlineMock.useSubjectOutline.mockReturnValue({
    state: { status: "ready", value: view() },
    reload: vi.fn(),
    mutate: vi.fn(),
  });
  domainMock.useDomain.mockReturnValue(null);
  clientMock.data.mockReset();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  setTodayOverride(null);
});

describe("科目页 把学过的放到画布", () => {
  it("no canvas with pages: secondary button with hint, places once and shows 正在放…", async () => {
    let resolvePlace: (value: unknown) => void = () => undefined;
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "canvas.fromCoursePreview") {
        return Promise.resolve({ ok: true, data: { course: "demo", canvasId: null, total: 3, missing: 3 } });
      }
      if (request.kind === "canvas.fromCourse") {
        return new Promise((resolve) => {
          resolvePlace = resolve;
        });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "no" });
    });
    const { onCanvasPlaced } = renderPage();
    const button = await screen.findByRole("button", { name: conceptStrings.placeOnCanvas });
    expect(button.className).toContain("bear-btn");
    expect(button.className).toContain("bear-btn-secondary");
    expect(button.getAttribute("title")).toBe(conceptStrings.placeHint(3));
    await userEvent.click(button);
    const placing = await screen.findByRole("button", { name: conceptStrings.placing });
    expect((placing as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(placing);
    expect(
      clientMock.data.mock.calls.filter((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.fromCourse"),
    ).toHaveLength(1);
    const placed = { canvasId: "2026-11-17-01", title: "演示课", created: true, added: 3, total: 3 };
    resolvePlace({ ok: true, data: placed });
    await waitFor(() => expect(onCanvasPlaced).toHaveBeenCalledWith(placed));
  });

  it("existing canvas with new pages: 打开画布 + supplement link; existing without new pages: only 打开画布", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "canvas.fromCoursePreview") {
        return Promise.resolve({ ok: true, data: { course: "demo", canvasId: "c1", total: 3, missing: 2 } });
      }
      if (request.kind === "canvas.fromCourse") {
        return Promise.resolve({ ok: true, data: { canvasId: "c1", title: "演示课", created: false, added: 2, total: 3 } });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "no" });
    });
    const first = renderPage();
    const open = await screen.findByRole("button", { name: conceptStrings.openCanvas });
    await userEvent.click(open);
    expect(first.onOpenCanvas).toHaveBeenCalledWith("c1");
    await userEvent.click(screen.getByRole("button", { name: conceptStrings.supplement(2) }));
    await waitFor(() =>
      expect(first.onCanvasPlaced).toHaveBeenCalledWith({
        canvasId: "c1",
        title: "演示课",
        created: false,
        added: 2,
        total: 3,
      }),
    );
    first.unmount();

    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "canvas.fromCoursePreview") {
        return Promise.resolve({ ok: true, data: { course: "demo", canvasId: "c1", total: 3, missing: 0 } });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "no" });
    });
    renderPage();
    expect(await screen.findByRole("button", { name: conceptStrings.openCanvas })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /补上新学的/ })).toBeNull();
  });

  it("no pages at all: no button", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "canvas.fromCoursePreview") {
        return Promise.resolve({ ok: true, data: { course: "demo", canvasId: null, total: 0, missing: 0 } });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "no" });
    });
    renderPage();
    await waitFor(() => expect(clientMock.data).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: conceptStrings.placeOnCanvas })).toBeNull();
    expect(screen.queryByRole("button", { name: conceptStrings.openCanvas })).toBeNull();
  });

  it("failure writes the reason under the button and restores it", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "canvas.fromCoursePreview") {
        return Promise.resolve({ ok: true, data: { course: "demo", canvasId: null, total: 2, missing: 2 } });
      }
      if (request.kind === "canvas.fromCourse") {
        return Promise.resolve({ ok: false, code: "invalid-request", error: "这门科目还没有链接课程" });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "no" });
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: conceptStrings.placeOnCanvas }));
    expect(await screen.findByText("这门科目还没有链接课程")).toBeTruthy();
    expect(screen.getByRole("button", { name: conceptStrings.placeOnCanvas })).toBeTruthy();
  });
});
