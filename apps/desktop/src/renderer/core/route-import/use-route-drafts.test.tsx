import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { RouteDraftEntry } from "@shared/route-draft.js";
import { useRouteDrafts } from "./use-route-drafts.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const IMPORT: RouteDraftEntry = {
  slug: "computer-v19",
  title: "计算机知识体系 v19",
  cycles: 12,
  filled: 0,
  subjects: 22,
  updated: "2026-12-10",
};

const FILL: RouteDraftEntry = {
  slug: "current-route",
  title: "两年学习路线",
  cycles: 12,
  filled: 3,
  subjects: 22,
  updated: "2026-12-09",
};

const BROKEN: RouteDraftEntry = { slug: "broken", error: "坏了" };

const ok = (data: unknown) => Promise.resolve({ ok: true, data });
const fail = (error: string) => Promise.resolve({ ok: false, code: "script-failed", error });

function mockData(entries: RouteDraftEntry[]): void {
  clientMock.data.mockImplementation((request: { kind: string; slug?: string }) => {
    if (request.kind === "route.drafts") return ok(entries);
    if (request.kind === "route.drop") return ok({ ok: true, slug: request.slug, dropped: true });
    return fail("unexpected");
  });
}

function draftsCalls(): number {
  return clientMock.data.mock.calls.filter(([request]) => (request as { kind: string }).kind === "route.drafts").length;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  clientMock.data.mockReset();
});

describe("useRouteDrafts", () => {
  it("有导入草稿：出「打开核对」", async () => {
    mockData([IMPORT]);
    const { result } = renderHook(() => useRouteDrafts());
    await waitFor(() => expect(result.current.banner).not.toBeNull());
    expect(result.current.banner).toEqual({
      slug: "computer-v19",
      kind: "import",
      line: "有一份没确认的路线草稿：计算机知识体系 v19（12-10 存的）",
      open: "打开核对",
      drop: "丢掉",
    });
  });

  it("只有 current-route：出「接着填」", async () => {
    mockData([FILL]);
    const { result } = renderHook(() => useRouteDrafts());
    await waitFor(() => expect(result.current.banner).not.toBeNull());
    expect(result.current.banner).toEqual({
      slug: "current-route",
      kind: "fill",
      line: "有一份资料还没写进计划",
      open: "接着填",
      drop: "丢掉",
    });
  });

  it("刚导入、一门没填的 current-route：也是「有一份资料还没写进计划」", async () => {
    mockData([{ ...FILL, filled: 0 }]);
    const { result } = renderHook(() => useRouteDrafts());
    await waitFor(() => expect(result.current.banner).not.toBeNull());
    expect(result.current.banner?.line).toBe("有一份资料还没写进计划");
    expect(result.current.banner?.kind).toBe("fill");
  });

  it("没有草稿或只有读坏的：不出提示", async () => {
    mockData([BROKEN]);
    const { result } = renderHook(() => useRouteDrafts());
    await waitFor(() => expect(draftsCalls()).toBe(1));
    expect(result.current.banner).toBeNull();
  });

  it("两份导入草稿取较新的那份", async () => {
    const older: RouteDraftEntry = { ...IMPORT, slug: "old-route", title: "旧计划", updated: "2026-12-09" };
    const newer: RouteDraftEntry = { ...IMPORT, slug: "new-route", title: "新计划", updated: "2026-12-11" };
    mockData([older, newer]);
    const { result } = renderHook(() => useRouteDrafts());
    await waitFor(() => expect(result.current.banner).not.toBeNull());
    expect(result.current.banner?.slug).toBe("new-route");
    expect(result.current.banner?.line).toContain("新计划（12-11 存的）");
  });

  it("导入草稿优先于 current-route", async () => {
    mockData([FILL, IMPORT]);
    const { result } = renderHook(() => useRouteDrafts());
    await waitFor(() => expect(result.current.banner).not.toBeNull());
    expect(result.current.banner?.kind).toBe("import");
  });

  it("丢掉成功后重读列表", async () => {
    mockData([IMPORT]);
    const { result } = renderHook(() => useRouteDrafts());
    await waitFor(() => expect(result.current.banner).not.toBeNull());

    await act(async () => {
      result.current.onDrop("computer-v19");
      await Promise.resolve();
    });

    await waitFor(() => expect(draftsCalls()).toBe(2));
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "route.drop", slug: "computer-v19" });
    expect(result.current.error).toBeNull();
  });

  it("丢掉失败时出「没改成：」", async () => {
    mockData([IMPORT]);
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "route.drafts") return ok([IMPORT]);
      return fail("没库");
    });
    const { result } = renderHook(() => useRouteDrafts());
    await waitFor(() => expect(result.current.banner).not.toBeNull());

    await act(async () => {
      result.current.onDrop("computer-v19");
      await Promise.resolve();
    });

    expect(result.current.error).toBe("没改成：没库");
    expect(result.current.busy).toBe(false);
  });

  it("在飞时再点只发一次", async () => {
    mockData([IMPORT]);
    const pending = deferred<{ ok: true; data: unknown }>();
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "route.drafts") return ok([IMPORT]);
      if (request.kind === "route.drop") return pending.promise;
      return fail("unexpected");
    });
    const { result } = renderHook(() => useRouteDrafts());
    await waitFor(() => expect(result.current.banner).not.toBeNull());

    await act(async () => {
      result.current.onDrop("computer-v19");
      result.current.onDrop("computer-v19");
      await Promise.resolve();
    });

    const dropCalls = clientMock.data.mock.calls.filter(([request]) => (request as { kind: string }).kind === "route.drop");
    expect(dropCalls).toHaveLength(1);
    expect(result.current.busy).toBe(true);

    await act(async () => {
      pending.resolve({ ok: true, data: { ok: true, slug: "computer-v19", dropped: true } });
      await Promise.resolve();
    });
    expect(result.current.busy).toBe(false);
  });
});
