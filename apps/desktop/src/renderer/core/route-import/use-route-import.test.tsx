import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { RouteDraftEntry, RouteRow, RouteShape, RouteShow } from "@shared/route-draft.js";
import type { RouteReadReply } from "@shared/route-read.js";
import { useRouteImport, type ImportPhase } from "./use-route-import.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
const requestMock = vi.hoisted(() => ({ requestRouteRead: vi.fn() }));
const ensureMock = vi.hoisted(() => ({ ensureFillDraft: vi.fn() }));

vi.mock("../client.js", () => ({ data: clientMock.data }));
vi.mock("./request.js", () => ({ requestRouteRead: requestMock.requestRouteRead }));
vi.mock("../today.js", () => ({ todayKey: () => "2026-12-13" }));
vi.mock("./fill-draft.js", () => ({
  ensureFillDraft: ensureMock.ensureFillDraft,
  FILL_SLUG: "current-route",
}));

const ok = (data: unknown) => Promise.resolve({ ok: true, data });
const fail = (error: string) => Promise.resolve({ ok: false, code: "script-failed", error });

function row(id: string, main: string[], aux: string[]): RouteRow {
  return { id, start: "", end: "", main, aux, status: "", recovery: false };
}

function show(overrides: Partial<RouteShow> = {}): RouteShow {
  return {
    slug: "route-20261213",
    title: "计算机知识体系 v19",
    shape: { cycleWeeks: 7, deepPerWeek: 4, recovery: null },
    source: { ref: "539 行", lines: {}, missed: [] },
    rows: [row("C2", ["算法"], ["计算理论"])],
    kept: [],
    problems: [],
    notes: [],
    materials: [],
    diff: { same: [], changed: [], added: [], removed: [] },
    ...overrides,
  };
}

function reply(slug: string): RouteReadReply {
  return { type: "route-read-reply", requestId: "r", ok: true, slug };
}

function mockData(entries: RouteDraftEntry[], showFor: (slug: string) => RouteShow = (slug) => show({ slug })): void {
  clientMock.data.mockImplementation((request: { kind: string; slug?: string }) => {
    switch (request.kind) {
      case "route.drafts":
        return ok(entries);
      case "route.show":
        return ok(showFor(request.slug ?? ""));
      case "route.accept":
        return ok({ ok: true, slug: request.slug, cycles: 1, materials: 0, jj: "abc" });
      case "route.drop":
        return ok({ ok: true, slug: request.slug, dropped: true });
      case "route.setShape":
        return ok({ ok: true, slug: request.slug });
      default:
        return fail("unexpected");
    }
  });
}

function kinds(): string[] {
  return clientMock.data.mock.calls.map(([request]) => (request as { kind: string }).kind);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function reviewOf(phase: ImportPhase) {
  if (phase.step !== "review") throw new Error(`not review: ${phase.step}`);
  return phase;
}

beforeEach(() => {
  clientMock.data.mockReset();
  requestMock.requestRouteRead.mockReset();
  ensureMock.ensureFillDraft.mockReset();
  requestMock.requestRouteRead.mockImplementation((request: { slug: string }) => Promise.resolve(reply(request.slug)));
  ensureMock.ensureFillDraft.mockResolvedValue({ ok: true });
});

describe("useRouteImport", () => {
  it("坏扩展名：停在选文件并说明，什么都不发", async () => {
    const { result } = renderHook(() => useRouteImport(vi.fn()));
    await act(async () => {
      result.current.pick({ path: "/x/plan.docx", name: "plan.docx" });
      await Promise.resolve();
    });

    expect(result.current.phase).toEqual({ step: "pick", error: "只认 Markdown、PDF、纯文本文件" });
    expect(clientMock.data).not.toHaveBeenCalled();
    expect(requestMock.requestRouteRead).not.toHaveBeenCalled();
  });

  it("Markdown 文件一路读到核对", async () => {
    mockData([]);
    const { result } = renderHook(() => useRouteImport(vi.fn()));

    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));

    expect(requestMock.requestRouteRead).toHaveBeenCalledWith({ slug: "route-20261213", path: "/x/plan.md" });
    expect(reviewOf(result.current.phase).view.title).toBe("学根读到的路线");
    expect(kinds()).toEqual(["route.drafts", "route.show"]);
  });

  it("已有同名草稿时用 -2", async () => {
    mockData([{ slug: "route-20261213", title: "旧的", cycles: 1, filled: 0, subjects: 1, updated: "2026-12-13" }]);
    const { result } = renderHook(() => useRouteImport(vi.fn()));

    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));

    expect(requestMock.requestRouteRead).toHaveBeenCalledWith({ slug: "route-20261213-2", path: "/x/plan.md" });
  });

  it("粘贴文本时名字用「粘贴计划文本」", async () => {
    mockData([]);
    const pending = deferred<RouteReadReply>();
    requestMock.requestRouteRead.mockReturnValueOnce(pending.promise);
    const { result } = renderHook(() => useRouteImport(vi.fn()));

    await act(async () => {
      result.current.pick({ text: "计划正文" });
      await Promise.resolve();
    });

    expect(result.current.phase).toEqual({ step: "reading", name: "粘贴计划文本" });
    await act(async () => {
      pending.resolve(reply("route-20261213"));
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));
    expect(requestMock.requestRouteRead).toHaveBeenCalledWith({ slug: "route-20261213", text: "计划正文" });
  });

  it("读失败：进 failed 并带上原因", async () => {
    mockData([]);
    requestMock.requestRouteRead.mockResolvedValue({
      type: "route-read-reply",
      requestId: "r",
      ok: false,
      error: "文件读不了",
    });
    const { result } = renderHook(() => useRouteImport(vi.fn()));

    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("failed"));

    expect(result.current.phase).toEqual({
      step: "failed",
      name: "plan.md",
      message: "没读出来：文件读不了",
    });
  });

  it("重新读用记住的同一个 slug", async () => {
    mockData([]);
    const { result } = renderHook(() => useRouteImport(vi.fn()));
    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));

    await act(async () => {
      result.current.reread();
      await Promise.resolve();
    });
    await waitFor(() => expect(requestMock.requestRouteRead).toHaveBeenCalledTimes(2));

    const calls = requestMock.requestRouteRead.mock.calls.map(([request]) => request as { slug: string });
    expect(calls[1]?.slug).toBe(calls[0]?.slug);
    expect(kinds().filter((kind) => kind === "route.drafts")).toHaveLength(1);
  });

  it("reading 中 reset 再 pick 第二个文件，第一份回复晚到不覆盖", async () => {
    const first = deferred<RouteReadReply>();
    const second = deferred<RouteReadReply>();
    requestMock.requestRouteRead.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    let draftCalls = 0;
    clientMock.data.mockImplementation((request: { kind: string; slug?: string }) => {
      if (request.kind === "route.drafts") {
        draftCalls += 1;
        return ok(
          draftCalls === 1
            ? []
            : [{ slug: "route-20261213", title: "旧的", cycles: 1, filled: 0, subjects: 1, updated: "2026-12-13" }],
        );
      }
      if (request.kind === "route.show") return ok(show({ slug: request.slug ?? "", title: `读到 ${request.slug}` }));
      return fail("unexpected");
    });

    const { result } = renderHook(() => useRouteImport(vi.fn()));
    await act(async () => {
      result.current.pick({ path: "/x/a.md", name: "a.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(requestMock.requestRouteRead).toHaveBeenCalledTimes(1));
    expect(result.current.phase).toEqual({ step: "reading", name: "a.md" });

    await act(async () => {
      result.current.reset();
      await Promise.resolve();
    });
    expect(result.current.phase).toEqual({ step: "pick", error: null });

    await act(async () => {
      result.current.pick({ path: "/x/b.md", name: "b.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(requestMock.requestRouteRead).toHaveBeenCalledTimes(2));

    await act(async () => {
      second.resolve(reply("route-20261213-2"));
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));
    expect(reviewOf(result.current.phase).slug).toBe("route-20261213-2");

    await act(async () => {
      first.resolve(reply("route-20261213"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(reviewOf(result.current.phase).slug).toBe("route-20261213-2");
  });

  it("改周期设置后刷新核对内容", async () => {
    let shape: RouteShape = { cycleWeeks: 7, deepPerWeek: 4, recovery: null };
    mockData([], (slug) => show({ slug, shape }));
    clientMock.data.mockImplementation((request: { kind: string; slug?: string; shape?: RouteShape }) => {
      switch (request.kind) {
        case "route.drafts":
          return ok([]);
        case "route.show":
          return ok(show({ slug: request.slug ?? "", shape }));
        case "route.setShape":
          shape = request.shape ?? shape;
          return ok({ ok: true, slug: request.slug });
        default:
          return fail("unexpected");
      }
    });
    const { result } = renderHook(() => useRouteImport(vi.fn()));
    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));

    const next: RouteShape = { cycleWeeks: 6, deepPerWeek: 3, recovery: { every: 2, weeks: 1 } };
    await act(async () => {
      result.current.setShape(next);
      await Promise.resolve();
    });
    await waitFor(() => expect(reviewOf(result.current.phase).view.shape).toEqual(next));
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "route.setShape", slug: "route-20261213", shape: next });
  });

  it("检查没通过时 accept 不发请求", async () => {
    mockData([], (slug) => show({ slug, problems: ["C2 重复"] }));
    const { result } = renderHook(() => useRouteImport(vi.fn()));
    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));
    expect(reviewOf(result.current.phase).view.canAccept).toBe(false);

    await act(async () => {
      result.current.accept();
      await Promise.resolve();
    });

    expect(kinds()).not.toContain("route.accept");
    expect(result.current.phase.step).toBe("review");
  });

  it("接受后先写库再确保填资料草稿，最后 accepted", async () => {
    mockData([]);
    const onChanged = vi.fn();
    const { result } = renderHook(() => useRouteImport(onChanged));
    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));

    await act(async () => {
      result.current.accept();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase).toEqual({ step: "accepted" }));

    expect(kinds()).toEqual(["route.drafts", "route.show", "route.accept"]);
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "route.accept",
      slug: "route-20261213",
      today: "2026-12-13",
    });
    expect(ensureMock.ensureFillDraft).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("accept 返回前关弹框：成功后仍通知外面刷新一次，phase 保持 pick", async () => {
    const pending = deferred<{ ok: true; data: unknown }>();
    clientMock.data.mockImplementation((request: { kind: string; slug?: string }) => {
      if (request.kind === "route.drafts") return ok([]);
      if (request.kind === "route.show") return ok(show({ slug: request.slug ?? "" }));
      if (request.kind === "route.accept") return pending.promise;
      return fail("unexpected");
    });
    const onChanged = vi.fn();
    const { result } = renderHook(() => useRouteImport(onChanged));
    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));

    await act(async () => {
      result.current.accept();
      await Promise.resolve();
    });
    expect(kinds()).toContain("route.accept");

    await act(async () => {
      result.current.reset();
      await Promise.resolve();
    });
    expect(result.current.phase).toEqual({ step: "pick", error: null });

    await act(async () => {
      pending.resolve({ ok: true, data: { ok: true, slug: "route-20261213", cycles: 1, materials: 0, jj: "abc" } });
      await Promise.resolve();
    });

    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toEqual({ step: "pick", error: null });
    expect(ensureMock.ensureFillDraft).not.toHaveBeenCalled();
  });

  it("接受失败：留在核对并出「没改成：」", async () => {
    mockData([]);
    clientMock.data.mockImplementation((request: { kind: string; slug?: string }) => {
      if (request.kind === "route.drafts") return ok([]);
      if (request.kind === "route.show") return ok(show({ slug: request.slug ?? "" }));
      if (request.kind === "route.accept") return fail("撞课了");
      return fail("unexpected");
    });
    const { result } = renderHook(() => useRouteImport(vi.fn()));
    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));

    await act(async () => {
      result.current.accept();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.error).toBe("没改成：撞课了"));

    expect(result.current.phase.step).toBe("review");
    expect(ensureMock.ensureFillDraft).not.toHaveBeenCalled();
  });

  it("丢掉草稿：回选文件并通知外面刷新", async () => {
    mockData([]);
    const onChanged = vi.fn();
    const { result } = renderHook(() => useRouteImport(onChanged));
    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));

    await act(async () => {
      result.current.drop();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase).toEqual({ step: "pick", error: null }));

    expect(clientMock.data).toHaveBeenCalledWith({ kind: "route.drop", slug: "route-20261213" });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("先存着：回选文件、草稿留着，并通知外面刷新", async () => {
    mockData([]);
    const onChanged = vi.fn();
    const { result } = renderHook(() => useRouteImport(onChanged));
    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));

    await act(async () => {
      result.current.keep();
      await Promise.resolve();
    });

    expect(result.current.phase).toEqual({ step: "pick", error: null });
    expect(kinds()).not.toContain("route.drop");
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("askText：没选过是 null，文件带路径，粘贴用「粘贴计划文本」", async () => {
    mockData([]);
    const { result } = renderHook(() => useRouteImport(vi.fn()));
    expect(result.current.askText()).toBeNull();

    await act(async () => {
      result.current.pick({ path: "/x/plan.md", name: "plan.md" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));
    expect(result.current.askText()).toBe(
      "帮我把这份计划导入成路线：/x/plan.md。照 plan-intake 技能的路线层做。",
    );

    await act(async () => {
      result.current.reset();
      await Promise.resolve();
    });
    expect(result.current.askText()).toBeNull();

    await act(async () => {
      result.current.pick({ text: "计划正文" });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("review"));
    expect(result.current.askText()).toBe(
      "帮我把这份计划导入成路线：粘贴计划文本。照 plan-intake 技能的路线层做。",
    );
  });
});
