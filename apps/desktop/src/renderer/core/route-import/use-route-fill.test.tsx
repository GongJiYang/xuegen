import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { RouteCandidates, RouteRow, RouteShow } from "@shared/route-draft.js";
import { useRouteFill, type FillPhase, type RouteFill } from "./use-route-fill.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
const ensureMock = vi.hoisted(() => ({ ensureFillDraft: vi.fn() }));

vi.mock("../client.js", () => ({ data: clientMock.data }));
vi.mock("./fill-draft.js", () => ({
  ensureFillDraft: ensureMock.ensureFillDraft,
  FILL_SLUG: "current-route",
}));
vi.mock("../today.js", () => ({ todayKey: () => "2026-12-13" }));

type Material = RouteShow["materials"][number];
type Hook = { current: RouteFill };

const ok = (data: unknown) => Promise.resolve({ ok: true, data });
const fail = (error: string) => Promise.resolve({ ok: false, code: "script-failed", error });

function row(id: string, main: string[], aux: string[]): RouteRow {
  return { id, start: "", end: "", main, aux, status: "", recovery: false };
}

function material(subject: string, overrides: Partial<Material> = {}): Material {
  return {
    subject,
    cycle: "C2",
    lessons: 13,
    weeks: 4,
    title: `${subject}的书`,
    shelf: "algo",
    ref: null,
    practice: null,
    ...overrides,
  };
}

function fixture(materials: Material[] = []): RouteShow {
  return {
    slug: "current-route",
    title: "两年学习路线",
    shape: { cycleWeeks: 7, deepPerWeek: 4, recovery: null },
    source: { ref: "route.md", lines: {}, missed: [] },
    rows: [
      row("C2", ["数据结构与算法", "C 与系统编程"], ["计算机体系结构", "计算理论"]),
      row("C3", ["操作系统", "并发编程"], ["数据库系统"]),
    ],
    kept: [],
    problems: [],
    notes: [],
    materials,
    diff: { same: [], changed: [], added: [], removed: [] },
  };
}

function candidatesFor(subject: string): RouteCandidates {
  return {
    subject,
    id: null,
    items: [
      { title: "算法（第 4 版）", shelf: "algo", ref: null, registered: true, hasToc: true, lessons: 13 },
      { title: "CLRS", shelf: null, ref: "raw/clrs.pdf", registered: false, hasToc: false, lessons: null },
    ],
    reason: null,
  };
}

function mockClient(start: RouteShow): { show: () => RouteShow } {
  let current = start;
  clientMock.data.mockImplementation((request: { kind: string; material?: Material; subject?: string }) => {
    switch (request.kind) {
      case "route.show":
        return ok(current);
      case "route.candidates":
        return ok(candidatesFor(request.subject ?? ""));
      case "route.setMaterial": {
        const next = request.material as Material;
        const found = current.materials.findIndex((item) => item.subject === next.subject);
        const written: Material = {
          subject: next.subject,
          title: next.title,
          shelf: next.shelf,
          ref: next.ref,
          practice: next.practice,
          lessons: next.lessons,
          cycle: "C2",
          weeks: null,
        };
        current = {
          ...current,
          materials:
            found < 0
              ? [...current.materials, written]
              : current.materials.map((item, index) => (index === found ? written : item)),
        };
        return ok({ ok: true, slug: "current-route", subject: next.subject });
      }
      case "route.accept":
        return ok({ ok: true, slug: "current-route", cycles: 2, materials: current.materials.length, jj: "abc" });
      case "shelf.list":
        return ok([
          { slug: "algo", title: "算法（第 4 版）" },
          { slug: "broken", title: null },
          { slug: "ostep", title: "操作系统导论" },
        ]);
      default:
        return fail("unexpected");
    }
  });
  return { show: () => current };
}

function openPhase(phase: FillPhase) {
  if (phase.step !== "open") throw new Error(`not open: ${phase.step}`);
  return phase;
}

function rowsOf(phase: FillPhase) {
  const open = openPhase(phase);
  const candidates = open.candidates;
  if (candidates === "loading") throw new Error("candidates loading");
  if ("error" in candidates) throw new Error("candidates failed");
  return candidates.rows;
}

async function openAt(result: Hook, cycle: string | null): Promise<void> {
  await act(async () => {
    result.current.open(cycle);
    await Promise.resolve();
  });
  await waitFor(() => {
    const phase = result.current.phase;
    if (phase.step !== "open") throw new Error(`not open: ${phase.step}`);
    if (phase.candidates === "loading") throw new Error("candidates loading");
  });
}

function candidateSubjects(): string[] {
  return clientMock.data.mock.calls
    .map(([request]) => request as { kind: string; subject?: string })
    .filter((request) => request.kind === "route.candidates")
    .map((request) => request.subject ?? "");
}

beforeEach(() => {
  clientMock.data.mockReset();
  ensureMock.ensureFillDraft.mockReset();
  ensureMock.ensureFillDraft.mockResolvedValue({ ok: true });
});

describe("useRouteFill", () => {
  it("open(null) 停在第一门没填的", async () => {
    mockClient(fixture([material("C 与系统编程", { title: "C 程序设计语言", shelf: "c-book" })]));
    const { result } = renderHook(() => useRouteFill(vi.fn()));
    await openAt(result, null);

    expect(openPhase(result.current.phase).view.detail?.subject).toBe("数据结构与算法");
  });

  it("open(C3) 停在 C3 第一门", async () => {
    mockClient(fixture());
    const { result } = renderHook(() => useRouteFill(vi.fn()));
    await openAt(result, "C3");

    expect(openPhase(result.current.phase).view.detail?.subject).toBe("操作系统");
  });

  it("候选按门缓存：回到同一门不再发请求", async () => {
    mockClient(fixture());
    const { result } = renderHook(() => useRouteFill(vi.fn()));
    await openAt(result, null);

    await act(async () => {
      result.current.select("C 与系统编程");
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("open"));

    await act(async () => {
      result.current.select("数据结构与算法");
      await Promise.resolve();
    });

    expect(candidateSubjects()).toEqual(["数据结构与算法", "C 与系统编程"]);
    expect(openPhase(result.current.phase).view.detail?.subject).toBe("数据结构与算法");
  });

  it("choose 发对参数并刷新视图", async () => {
    mockClient(fixture());
    const { result } = renderHook(() => useRouteFill(vi.fn()));
    await openAt(result, null);

    await act(async () => {
      result.current.choose({ title: "算法（第 4 版）", shelf: "algo", ref: null });
      await Promise.resolve();
    });
    await waitFor(() => expect(openPhase(result.current.phase).view.detail?.material?.title).toBe("算法（第 4 版）"));

    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "route.setMaterial",
      slug: "current-route",
      material: {
        subject: "数据结构与算法",
        title: "算法（第 4 版）",
        shelf: "algo",
        ref: null,
        practice: null,
        lessons: null,
      },
    });
    expect(openPhase(result.current.phase).view.filled).toBe(1);
    expect(rowsOf(result.current.phase).find((item) => item.shelf === "algo")?.selected).toBe(true);
  });

  it("没 material 时 setPractice 只改暂存值，choose 时带上", async () => {
    mockClient(fixture());
    const { result } = renderHook(() => useRouteFill(vi.fn()));
    await openAt(result, null);

    await act(async () => {
      result.current.setPractice("book");
      await Promise.resolve();
    });

    expect(clientMock.data.mock.calls.some(([request]) => (request as { kind: string }).kind === "route.setMaterial")).toBe(false);
    expect(result.current.practice).toBe("book");

    await act(async () => {
      result.current.choose({ title: "算法（第 4 版）", shelf: "algo", ref: null });
      await Promise.resolve();
    });
    await waitFor(() => expect(openPhase(result.current.phase).view.detail?.material?.practice).toBe("book"));
  });

  it("有 material 时 setPractice 发 setMaterial，title/shelf 照旧", async () => {
    mockClient(fixture([material("数据结构与算法", { title: "算法（第 4 版）", shelf: "algo", practice: "book" })]));
    const { result } = renderHook(() => useRouteFill(vi.fn()));
    await openAt(result, null);
    await act(async () => {
      result.current.select("数据结构与算法");
      await Promise.resolve();
    });

    await act(async () => {
      result.current.setPractice("list");
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.practice).toBe("list"));

    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "route.setMaterial",
      slug: "current-route",
      material: {
        subject: "数据结构与算法",
        title: "算法（第 4 版）",
        shelf: "algo",
        ref: null,
        practice: "list",
        lessons: null,
      },
    });
  });

  it("上一门 / 下一门到头不动", async () => {
    mockClient(fixture());
    const { result } = renderHook(() => useRouteFill(vi.fn()));
    await openAt(result, null);
    expect(openPhase(result.current.phase).view.detail?.subject).toBe("数据结构与算法");

    await act(async () => {
      result.current.prev();
      await Promise.resolve();
    });
    expect(openPhase(result.current.phase).view.detail?.subject).toBe("数据结构与算法");

    await act(async () => {
      result.current.select("数据库系统");
      await Promise.resolve();
    });
    await act(async () => {
      result.current.next();
      await Promise.resolve();
    });
    expect(openPhase(result.current.phase).view.detail?.subject).toBe("数据库系统");
  });

  it("一门都没填时 write 不发请求", async () => {
    mockClient(fixture());
    const { result } = renderHook(() => useRouteFill(vi.fn()));
    await openAt(result, null);
    expect(openPhase(result.current.phase).view.canWrite).toBe(false);

    await act(async () => {
      result.current.write();
      await Promise.resolve();
    });

    expect(clientMock.data.mock.calls.some(([request]) => (request as { kind: string }).kind === "route.accept")).toBe(false);
    expect(result.current.phase.step).toBe("open");
  });

  it("write 成功后进 written 并通知外面", async () => {
    mockClient(fixture([material("数据结构与算法", { title: "算法（第 4 版）" })]));
    const onChanged = vi.fn();
    const { result } = renderHook(() => useRouteFill(onChanged));
    await openAt(result, null);

    await act(async () => {
      result.current.write();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.phase.step).toBe("written"));

    expect(result.current.phase).toEqual({ step: "written", line: "写进计划了：1 门" });
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "route.accept", slug: "current-route", today: "2026-12-13" });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("setMaterial 失败：出「没改成：」，停在填资料", async () => {
    mockClient(fixture());
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "route.show") return ok(fixture());
      if (request.kind === "route.candidates") return ok(candidatesFor("数据结构与算法"));
      if (request.kind === "route.setMaterial") return fail("撞了");
      return fail("unexpected");
    });
    const { result } = renderHook(() => useRouteFill(vi.fn()));
    await openAt(result, null);

    await act(async () => {
      result.current.choose({ title: "算法（第 4 版）", shelf: "algo", ref: null });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.error).toBe("没改成：撞了"));

    expect(result.current.phase.step).toBe("open");
    expect(result.current.busy).toBe(false);
  });

  it("shelfBooks 过滤掉没有书名、失败给空表", async () => {
    mockClient(fixture());
    const { result } = renderHook(() => useRouteFill(vi.fn()));
    await expect(result.current.shelfBooks()).resolves.toEqual([
      { slug: "algo", title: "算法（第 4 版）" },
      { slug: "ostep", title: "操作系统导论" },
    ]);

    clientMock.data.mockImplementation(() => fail("书房读不了"));
    await expect(result.current.shelfBooks()).resolves.toEqual([]);
  });

  it("close 回 closed 并通知外面", async () => {
    mockClient(fixture());
    const onChanged = vi.fn();
    const { result } = renderHook(() => useRouteFill(onChanged));
    await openAt(result, null);

    await act(async () => {
      result.current.close();
      await Promise.resolve();
    });

    expect(result.current.phase).toEqual({ step: "closed" });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});
