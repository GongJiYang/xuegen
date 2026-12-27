import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseRecordSummary } from "@shared/course-end.js";
import { useEndSummary } from "./use-end-summary.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const SUMMARY: CourseRecordSummary = {
  lesson: "D5",
  state: "done",
  reached: "两条定理都讲了",
  left: "没有",
  next: "先回扣定义",
};

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  clientMock.data.mockReset();
});

describe("useEndSummary", () => {
  it("does not request and returns null when not ready or without slug / record id", () => {
    const notReady = renderHook(() => useEndSummary("ctm", "2026-12-14-01", false, 0));
    expect(notReady.result.current).toBeNull();
    const noSlug = renderHook(() => useEndSummary(null, "2026-12-14-01", true, 0));
    expect(noSlug.result.current).toBeNull();
    const noId = renderHook(() => useEndSummary("ctm", null, true, 0));
    expect(noId.result.current).toBeNull();
    expect(clientMock.data).not.toHaveBeenCalled();
  });

  it("returns undefined while reading, then the three sentences", async () => {
    const pending = deferred<{ ok: true; data: CourseRecordSummary }>();
    clientMock.data.mockReturnValue(pending.promise);
    const { result } = renderHook(() => useEndSummary("ctm", "2026-12-14-01", true, 0));
    expect(result.current).toBeUndefined();
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "course.record",
      slug: "ctm",
      id: "2026-12-14-01",
    });
    await act(async () => {
      pending.resolve({ ok: true, data: SUMMARY });
      await pending.promise;
    });
    expect(result.current).toEqual(SUMMARY);
  });

  it("returns null when the record has no summary, the request fails, or it rejects", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: null });
    const empty = renderHook(() => useEndSummary("ctm", "2026-12-14-01", true, 0));
    await waitFor(() => expect(empty.result.current).toBeNull());

    clientMock.data.mockResolvedValue({ ok: false, code: "unknown", error: "坏了" });
    const failed = renderHook(() => useEndSummary("ctm", "2026-12-14-02", true, 0));
    await waitFor(() => expect(failed.result.current).toBeNull());

    clientMock.data.mockRejectedValue(new Error("断了"));
    const rejected = renderHook(() => useEndSummary("ctm", "2026-12-14-03", true, 0));
    await waitFor(() => expect(rejected.result.current).toBeNull());
  });

  it("keeps the previous result while re-reading after refresh changes", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: SUMMARY });
    const { result, rerender } = renderHook(
      ({ refresh }: { refresh: number }) => useEndSummary("ctm", "2026-12-14-01", true, refresh),
      { initialProps: { refresh: 1 } },
    );
    await waitFor(() => expect(result.current).toEqual(SUMMARY));

    const pending = deferred<{ ok: true; data: CourseRecordSummary | null }>();
    clientMock.data.mockReturnValue(pending.promise);
    rerender({ refresh: 2 });
    expect(result.current).toEqual(SUMMARY);
    expect(clientMock.data).toHaveBeenCalledTimes(2);

    await act(async () => {
      pending.resolve({ ok: true, data: null });
      await pending.promise;
    });
    expect(result.current).toBeNull();
  });

  it("drops the old course result when switching courses or records", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: SUMMARY });
    const { result, rerender } = renderHook(
      ({ slug, recordId }: { slug: string; recordId: string }) =>
        useEndSummary(slug, recordId, true, 0),
      { initialProps: { slug: "ctm", recordId: "2026-12-14-01" } },
    );
    await waitFor(() => expect(result.current).toEqual(SUMMARY));

    const pending = deferred<{ ok: true; data: CourseRecordSummary | null }>();
    clientMock.data.mockReturnValue(pending.promise);
    rerender({ slug: "epp", recordId: "2026-12-14-01" });
    expect(result.current).toBeUndefined();
    expect(clientMock.data).toHaveBeenLastCalledWith({
      kind: "course.record",
      slug: "epp",
      id: "2026-12-14-01",
    });
    await act(async () => {
      pending.resolve({ ok: true, data: null });
      await pending.promise;
    });
    expect(result.current).toBeNull();
  });

  it("ignores a late response from an earlier request", async () => {
    const first = deferred<{ ok: true; data: CourseRecordSummary | null }>();
    const second = deferred<{ ok: true; data: CourseRecordSummary | null }>();
    clientMock.data.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result, rerender } = renderHook(
      ({ slug }: { slug: string }) => useEndSummary(slug, "2026-12-14-01", true, 0),
      { initialProps: { slug: "ctm" } },
    );
    rerender({ slug: "epp" });
    await act(async () => {
      second.resolve({ ok: true, data: { ...SUMMARY, lesson: "E1", reached: "新课程的句子" } });
      await second.promise;
    });
    await act(async () => {
      first.resolve({ ok: true, data: SUMMARY });
      await first.promise;
    });
    expect(result.current?.reached).toBe("新课程的句子");
  });

  it("stops updating after unmount", async () => {
    const pending = deferred<{ ok: true; data: CourseRecordSummary }>();
    clientMock.data.mockReturnValue(pending.promise);
    const { result, unmount } = renderHook(() => useEndSummary("ctm", "2026-12-14-01", true, 0));
    expect(result.current).toBeUndefined();
    unmount();
    await act(async () => {
      pending.resolve({ ok: true, data: SUMMARY });
      await pending.promise;
    });
    expect(result.current).toBeUndefined();
  });
});
