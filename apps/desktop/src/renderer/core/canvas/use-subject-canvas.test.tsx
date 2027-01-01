import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NavPage } from "../nav/use-nav-page.js";
import { todayKey } from "../today.js";
import { useSubjectCanvas } from "./use-subject-canvas.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

function item(id: string, over: Partial<CanvasListItem> = {}): CanvasListItem {
  return {
    id,
    title: id,
    subject: null,
    type: "note",
    created: "2026-12-01T00:00:00.000Z",
    updated: "2026-12-22T09:00:00.000Z",
    worked: "2026-12-22T09:00:00.000Z",
    nodes: 0,
    ...over,
  };
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve(value: T): void;
} {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function harness(initial: { items?: CanvasListItem[]; page?: NavPage } = {}) {
  const reload = vi.fn();
  const openCanvas = vi.fn();
  const showToast = vi.fn();
  const hook = renderHook(
    (props: { items: CanvasListItem[]; page: NavPage }) =>
      useSubjectCanvas({
        canvases: { items: props.items, reload },
        page: props.page,
        openCanvas,
        showToast,
      }),
    {
      initialProps: {
        items: initial.items ?? [],
        page: initial.page ?? "session",
      },
    },
  );
  return { ...hook, reload, openCanvas, showToast };
}

beforeEach(() => {
  clientMock.data.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("useSubjectCanvas", () => {
  it("列表里已有这科 home 画布就直接打开，不发请求", () => {
    const { result, openCanvas } = harness({
      items: [item("home-1", { subject: "discrete-math", home: true })],
    });
    act(() => result.current.open("discrete-math"));
    expect(openCanvas).toHaveBeenCalledWith("home-1");
    expect(clientMock.data).not.toHaveBeenCalled();
  });

  it("没有就发一次 openSubject，刷新列表再打开；已有的不动视野，新建的看全部", async () => {
    const first = deferred<{ ok: true; data: { canvasId: string; title: string; created: boolean } }>();
    clientMock.data.mockReturnValueOnce(first.promise);
    const { result, reload, openCanvas } = harness();
    act(() => result.current.open("discrete-math"));
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "canvas.openSubject",
      subject: "discrete-math",
      today: todayKey(),
    });
    await act(async () => {
      first.resolve({ ok: true, data: { canvasId: "home-1", title: "离散数学", created: false } });
      await first.promise;
    });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(openCanvas).toHaveBeenCalledWith("home-1", false);
    expect(reload.mock.invocationCallOrder[0]).toBeLessThan(openCanvas.mock.invocationCallOrder[0] ?? 0);

    const second = deferred<{ ok: true; data: { canvasId: string; title: string; created: boolean } }>();
    clientMock.data.mockReturnValueOnce(second.promise);
    act(() => result.current.open("discrete-math"));
    await act(async () => {
      second.resolve({ ok: true, data: { canvasId: "home-2", title: "离散数学", created: true } });
      await second.promise;
    });
    expect(openCanvas).toHaveBeenLastCalledWith("home-2", true);
  });

  it("等的时候连点三下只发一次", () => {
    const pending = deferred<{ ok: true; data: { canvasId: string; title: string; created: boolean } }>();
    clientMock.data.mockReturnValueOnce(pending.promise);
    const { result } = harness();
    act(() => {
      result.current.open("discrete-math");
      result.current.open("discrete-math");
      result.current.open("discrete-math");
    });
    expect(clientMock.data).toHaveBeenCalledTimes(1);
    act(() => {
      pending.resolve({ ok: true, data: { canvasId: "home-1", title: "离散数学", created: false } });
    });
  });

  it("甲科没回来时点乙科，晚到的甲科不把人拉走", async () => {
    const first = deferred<{ ok: true; data: { canvasId: string; title: string; created: boolean } }>();
    const second = deferred<{ ok: true; data: { canvasId: string; title: string; created: boolean } }>();
    clientMock.data
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);
    const { result, openCanvas } = harness();
    act(() => result.current.open("discrete-math"));
    act(() => result.current.open("ctm"));
    expect(clientMock.data).toHaveBeenCalledTimes(2);
    await act(async () => {
      first.resolve({ ok: true, data: { canvasId: "home-a", title: "离散数学", created: false } });
      await first.promise;
    });
    expect(openCanvas).not.toHaveBeenCalled();
    await act(async () => {
      second.resolve({ ok: true, data: { canvasId: "home-b", title: "计算理论", created: false } });
      await second.promise;
    });
    expect(openCanvas).toHaveBeenCalledTimes(1);
    expect(openCanvas).toHaveBeenCalledWith("home-b", false);
  });

  it("点了甲科再去别的页或取消掉，晚到的结果不打开", async () => {
    const toPage = deferred<{ ok: true; data: { canvasId: string; title: string; created: boolean } }>();
    clientMock.data.mockReturnValueOnce(toPage.promise);
    const onPage = harness({ page: "session" });
    act(() => onPage.result.current.open("discrete-math"));
    onPage.rerender({ items: [], page: "planbook" });
    await act(async () => {
      toPage.resolve({ ok: true, data: { canvasId: "home-a", title: "离散数学", created: false } });
      await toPage.promise;
    });
    expect(onPage.openCanvas).not.toHaveBeenCalled();
    expect(onPage.reload).not.toHaveBeenCalled();

    const canceled = deferred<{ ok: true; data: { canvasId: string; title: string; created: boolean } }>();
    clientMock.data.mockReturnValueOnce(canceled.promise);
    const samePage = harness({ page: "session" });
    act(() => samePage.result.current.open("discrete-math"));
    act(() => samePage.result.current.cancel());
    await act(async () => {
      canceled.resolve({ ok: true, data: { canvasId: "home-a", title: "离散数学", created: false } });
      await canceled.promise;
    });
    expect(samePage.openCanvas).not.toHaveBeenCalled();
  });

  it("列表里有两张 home 时打开 created 最早的那张", () => {
    const { result, openCanvas } = harness({
      items: [
        item("late", { subject: "discrete-math", home: true, created: "2026-02-01T00:00:00.000Z" }),
        item("early", { subject: "discrete-math", home: true, created: "2026-01-01T00:00:00.000Z" }),
      ],
    });
    act(() => result.current.open("discrete-math"));
    expect(openCanvas).toHaveBeenCalledWith("early");
  });

  it("失败留在原来那页，提示里写原因；再点一次重新发", async () => {
    const failed = deferred<{ ok: false; code: "invalid-request"; error: string }>();
    const retried = deferred<{ ok: true; data: { canvasId: string; title: string; created: boolean } }>();
    clientMock.data
      .mockImplementationOnce(() => failed.promise)
      .mockImplementationOnce(() => retried.promise);
    const { result, openCanvas, showToast } = harness();
    act(() => result.current.open("discrete-math"));
    await act(async () => {
      failed.resolve({ ok: false, code: "invalid-request", error: "写坏了" });
      await failed.promise;
    });
    expect(openCanvas).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith("这科的画布打不开：写坏了");
    act(() => result.current.open("discrete-math"));
    expect(clientMock.data).toHaveBeenCalledTimes(2);
    await act(async () => {
      retried.resolve({ ok: true, data: { canvasId: "home-1", title: "离散数学", created: false } });
      await retried.promise;
    });
    await waitFor(() => expect(openCanvas).toHaveBeenCalledWith("home-1", false));
  });
});
