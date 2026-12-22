import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ data: vi.fn() }));

vi.mock("../client.js", () => ({ data: h.data }));

import { useBookPage } from "./use-book-page.js";

const PAGE = {
  book: "epp-mini",
  from: 264,
  to: 265,
  label: "《epp-mini》书内 pp.264–265",
  text: "原书文字\n",
};

describe("useBookPage", () => {
  beforeEach(() => {
    h.data.mockReset();
  });

  it("returns an error without calling the data channel when course is null", () => {
    const { result } = renderHook(() => useBookPage(null, 264, 265));
    expect(result.current.status).toBe("error");
    if (result.current.status === "error") {
      expect(result.current.message).toBe("没认出这是哪门课，读不到原书");
    }
    expect(h.data).not.toHaveBeenCalled();
  });

  it("fetches the course's book pages and exposes label, text and range", async () => {
    h.data.mockResolvedValue({ ok: true, data: PAGE });
    const { result } = renderHook(() => useBookPage("demo", 264, 265));
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(h.data).toHaveBeenCalledWith({
      kind: "shelf.pageText",
      course: "demo",
      from: 264,
      to: 265,
    });
    expect(result.current).toEqual({
      status: "ready",
      value: { label: PAGE.label, text: PAGE.text, from: 264, to: 265 },
    });
  });

  it("refetches when parameters change and ignores stale replies", async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    h.data.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const { result, rerender } = renderHook(
      ({ course, from, to }: { course: string; from: number; to: number }) =>
        useBookPage(course, from, to),
      { initialProps: { course: "demo", from: 1, to: 2 } },
    );
    expect(h.data).toHaveBeenCalledTimes(1);
    rerender({ course: "demo", from: 3, to: 4 });
    expect(h.data).toHaveBeenCalledTimes(2);
    expect(h.data).toHaveBeenLastCalledWith({
      kind: "shelf.pageText",
      course: "demo",
      from: 3,
      to: 4,
    });
    await act(async () => {
      resolvers[1]?.({
        ok: true,
        data: { book: "epp-mini", from: 3, to: 4, label: "第二段", text: "新的" },
      });
    });
    await waitFor(() =>
      expect(result.current).toEqual({
        status: "ready",
        value: { label: "第二段", text: "新的", from: 3, to: 4 },
      }),
    );
    await act(async () => {
      resolvers[0]?.({
        ok: true,
        data: { book: "epp-mini", from: 1, to: 2, label: "第一段", text: "旧的" },
      });
    });
    expect(result.current).toEqual({
      status: "ready",
      value: { label: "第二段", text: "新的", from: 3, to: 4 },
    });
  });

  it("turns a failed data response into an error state", async () => {
    h.data.mockResolvedValue({ ok: false, code: "invalid-request", error: "找不到这门课" });
    const { result } = renderHook(() => useBookPage("missing", 1, 2));
    await waitFor(() => expect(result.current.status).toBe("error"));
    if (result.current.status === "error") {
      expect(result.current.code).toBe("invalid-request");
      expect(result.current.message).toContain("找不到这门课");
      expect(result.current.message).not.toContain("请求格式非法");
    }
  });

  it("falls back to the translated summary when the failure detail is empty", async () => {
    h.data.mockResolvedValue({ ok: false, code: "invalid-request", error: "" });
    const { result } = renderHook(() => useBookPage("missing", 1, 2));
    await waitFor(() => expect(result.current.status).toBe("error"));
    if (result.current.status === "error") {
      expect(result.current.message).toBe("请求格式非法。");
    }
  });
});
