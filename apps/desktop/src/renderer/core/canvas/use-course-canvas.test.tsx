import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasFromCoursePreviewResult, CanvasFromCourseResult } from "@shared/canvas-course.js";
import { VaultReloadProvider } from "../board/reload-registry.js";
import { useCourseCanvas } from "./use-course-canvas.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const preview: CanvasFromCoursePreviewResult = {
  course: "demo",
  canvasId: null,
  total: 3,
  missing: 3,
};
const placed: CanvasFromCourseResult = {
  canvasId: "2026-12-22-01",
  title: "演示",
  created: true,
  added: 3,
  total: 3,
};

function wrapper({ children }: { children: React.ReactNode }): React.ReactElement {
  return <VaultReloadProvider>{children}</VaultReloadProvider>;
}

beforeEach(() => {
  clientMock.data.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("useCourseCanvas", () => {
  it("loads preview and places once; second click while placing is ignored", async () => {
    let resolvePlace: ((value: unknown) => void) | null = null;
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "canvas.fromCoursePreview") return Promise.resolve({ ok: true, data: preview });
      if (request.kind === "canvas.fromCourse") {
        return new Promise((resolve) => {
          resolvePlace = resolve;
        });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "no" });
    });
    const onPlaced = vi.fn();
    const { result } = renderHook(
      () => useCourseCanvas({ subject: "demo", today: "2026-12-22", onPlaced }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.preview).toEqual(preview));
    act(() => {
      result.current.place();
      result.current.place();
    });
    expect(result.current.placing).toBe(true);
    expect(clientMock.data.mock.calls.filter((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.fromCourse")).toHaveLength(1);
    await act(async () => {
      resolvePlace?.({ ok: true, data: placed });
      await Promise.resolve();
    });
    expect(result.current.placing).toBe(false);
    expect(onPlaced).toHaveBeenCalledWith(placed);
  });

  it("shows failure reason below the button and restores placing", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "canvas.fromCoursePreview") return Promise.resolve({ ok: true, data: preview });
      if (request.kind === "canvas.fromCourse") return Promise.resolve({ ok: false, code: "invalid-request", error: "这门科目还没有链接课程" });
      return Promise.resolve({ ok: false, code: "unknown", error: "no" });
    });
    const { result } = renderHook(
      () => useCourseCanvas({ subject: "demo", today: "2026-12-22", onPlaced: vi.fn() }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.preview).toEqual(preview));
    await act(async () => {
      result.current.place();
      await Promise.resolve();
    });
    expect(result.current.placing).toBe(false);
    expect(result.current.error).toBe("这门科目还没有链接课程");
  });
});
