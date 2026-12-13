import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RouteShow } from "@shared/route-draft.js";
import { ensureFillDraft, FILL_SLUG } from "./fill-draft.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));
vi.mock("../today.js", () => ({ todayKey: () => "2026-12-13" }));

type Material = RouteShow["materials"][number];

function material(subject: string, overrides: Partial<Material> = {}): Material {
  return {
    subject,
    cycle: "C2",
    lessons: null,
    weeks: null,
    title: subject,
    shelf: "algo",
    ref: null,
    practice: null,
    ...overrides,
  };
}

function show(overrides: Partial<RouteShow> = {}): RouteShow {
  return {
    slug: FILL_SLUG,
    title: "两年学习路线",
    shape: { cycleWeeks: 7, deepPerWeek: 4, recovery: null },
    source: { ref: "route.md", lines: {}, missed: [] },
    rows: [],
    kept: [],
    problems: [],
    notes: [],
    materials: [],
    diff: { same: [], changed: [], added: [], removed: [] },
    ...overrides,
  };
}

const ok = (data: unknown) => Promise.resolve({ ok: true, data });
const fail = (error: string) => Promise.resolve({ ok: false, code: "script-failed", error });

function kinds(): string[] {
  return clientMock.data.mock.calls.map(([request]) => (request as { kind: string }).kind);
}

beforeEach(() => {
  clientMock.data.mockReset();
});

describe("ensureFillDraft", () => {
  it("没有 current-route 草稿时只从现在的路线生成一份", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "route.drafts") return ok([{ slug: "other-route", title: "别的", cycles: 1, filled: 0, subjects: 1, updated: "2026-12-10" }]);
      if (request.kind === "route.fromRoute") return ok({ ok: true, slug: FILL_SLUG, cycles: 2, materials: 0 });
      return fail("unexpected");
    });

    await expect(ensureFillDraft()).resolves.toEqual({ ok: true });
    expect(clientMock.data.mock.calls.map(([request]) => request)).toEqual([
      { kind: "route.drafts" },
      { kind: "route.fromRoute", slug: FILL_SLUG },
    ]);
  });

  it("草稿和现在的路线一致时不 drop、不重建", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "route.drafts") return ok([{ slug: FILL_SLUG, title: "两年", cycles: 2, filled: 1, subjects: 2, updated: "2026-12-10" }]);
      if (request.kind === "route.show") return ok(show({ diff: { same: ["C1", "C2"], changed: [], added: [], removed: [] } }));
      return fail("unexpected");
    });

    await expect(ensureFillDraft()).resolves.toEqual({ ok: true });
    expect(kinds()).toEqual(["route.drafts", "route.show"]);
  });

  it("路线变了：丢掉旧草稿、重建，只补回还在路线里且新草稿没有的资料", async () => {
    const old = show({
      materials: [
        material("算法", { title: "算法（第 4 版）", shelf: "algo", practice: "book" }),
        material("操作系统", { title: "操作系统导论", shelf: "ostep", cycle: "C1" }),
        material("计算理论", { title: "计算理论导引", shelf: null, ref: "raw/theory.pdf" }),
      ],
      diff: {
        same: [],
        changed: [{ id: "C2", main: { from: ["算法"], to: ["数据结构与算法"] }, aux: null }],
        added: [],
        removed: [],
      },
    });
    const rebuilt = show({
      rows: [
        { id: "C1", start: "", end: "", main: ["操作系统"], aux: [], status: "", recovery: false },
        { id: "C2", start: "", end: "", main: ["算法"], aux: ["计算理论"], status: "", recovery: false },
      ],
      kept: ["C1"],
      materials: [material("计算理论", { title: "计算理论导引", shelf: null, ref: "raw/theory.pdf" })],
      diff: { same: [], changed: [], added: [], removed: [] },
    });

    let shows = 0;
    clientMock.data.mockImplementation((request: { kind: string; material?: { subject: string } }) => {
      switch (request.kind) {
        case "route.drafts":
          return ok([{ slug: FILL_SLUG, title: "两年", cycles: 2, filled: 3, subjects: 3, updated: "2026-12-10" }]);
        case "route.show":
          shows += 1;
          return ok(shows === 1 ? old : rebuilt);
        case "route.drop":
          return ok({ ok: true, slug: FILL_SLUG, dropped: true });
        case "route.fromRoute":
          return ok({ ok: true, slug: FILL_SLUG, cycles: 2, materials: 1 });
        case "route.setMaterial":
          return ok({ ok: true, slug: FILL_SLUG, subject: request.material?.subject });
        default:
          return fail("unexpected");
      }
    });

    await expect(ensureFillDraft()).resolves.toEqual({ ok: true });
    expect(clientMock.data.mock.calls.map(([request]) => request)).toEqual([
      { kind: "route.drafts" },
      { kind: "route.show", slug: FILL_SLUG, today: "2026-12-13" },
      { kind: "route.drop", slug: FILL_SLUG },
      { kind: "route.fromRoute", slug: FILL_SLUG },
      { kind: "route.show", slug: FILL_SLUG, today: "2026-12-13" },
      {
        kind: "route.setMaterial",
        slug: FILL_SLUG,
        material: {
          subject: "算法",
          title: "算法（第 4 版）",
          shelf: "algo",
          ref: null,
          practice: "book",
          lessons: null,
        },
      },
    ]);
  });

  it("读草稿列表失败时返回错误，不再往下走", async () => {
    clientMock.data.mockImplementation(() => fail("没有库"));
    await expect(ensureFillDraft()).resolves.toEqual({ ok: false, error: "没有库" });
    expect(kinds()).toEqual(["route.drafts"]);
  });
});
