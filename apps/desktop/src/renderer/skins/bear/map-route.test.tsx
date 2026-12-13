import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RouteView } from "../../core/map/route-view.js";
import type { RouteDraftsBanner, RouteDraftsState } from "../../core/route-import/use-route-drafts.js";
import type { RouteImport } from "../../core/route-import/use-route-import.js";
import type { RouteFill } from "../../core/route-import/use-route-fill.js";
import type { RouteFillView as FillView } from "../../core/route-import/fill-view.js";
import { routeImportStrings as s } from "../../core/route-import/strings.js";
import { MapRoute } from "./map-route.js";

const routeHook = vi.hoisted(() => ({ useMapRoute: vi.fn() }));
const draftsHook = vi.hoisted(() => ({ useRouteDrafts: vi.fn() }));
const importHook = vi.hoisted(() => ({ useRouteImport: vi.fn() }));
const fillHook = vi.hoisted(() => ({ useRouteFill: vi.fn() }));

vi.mock("../../core/map/use-map-route.js", () => routeHook);
vi.mock("../../core/route-import/use-route-drafts.js", () => draftsHook);
vi.mock("../../core/route-import/use-route-import.js", () => importHook);
vi.mock("../../core/route-import/use-route-fill.js", () => fillHook);

afterEach(cleanup);

const VIEW: RouteView = {
  summary: "C1 进行中",
  empty: false,
  rows: [
    {
      key: "C1-2026-11-06",
      recovery: false,
      label: "C1",
      dates: "11-06 – 12-24",
      when: "now",
      mains: "离散数学",
      aux: "",
      est: "Epp 15 课",
      bar: 1,
      status: "进行中 · 01-12 收尾",
      tone: "now",
    },
    {
      key: "C2-2026-12-30",
      recovery: false,
      label: "C2",
      dates: "12-30 – 02-16",
      when: "next",
      mains: "数据结构与算法",
      aux: "",
      est: "待填",
      bar: null,
      status: "2 门待填",
      tone: "warn",
    },
  ],
};

function resource(state: { status: "loading" } | { status: "error"; message: string } | { status: "ready"; value: RouteView }) {
  return { state, reload: vi.fn(), mutate: vi.fn() };
}

function drafts(banner: RouteDraftsBanner | null = null, overrides: Partial<RouteDraftsState> = {}): RouteDraftsState {
  return { banner, busy: false, error: null, reload: vi.fn(), onDrop: vi.fn(), ...overrides };
}

function importApi(overrides: Partial<RouteImport> = {}): RouteImport {
  return {
    phase: { step: "pick", error: null },
    busy: false,
    error: null,
    pick: vi.fn(),
    reread: vi.fn(),
    openDraft: vi.fn(),
    setShape: vi.fn(),
    keep: vi.fn(),
    accept: vi.fn(),
    drop: vi.fn(),
    reset: vi.fn(),
    askText: () => null,
    ...overrides,
  };
}

function fillApi(overrides: Partial<RouteFill> = {}): RouteFill {
  const view: FillView = {
    title: s.fillTitle,
    sub: s.fillSub(1, 0),
    order: ["离散数学"],
    groups: [
      {
        key: "C2-main",
        label: s.groupMain("C2"),
        items: [{ subject: "离散数学", filled: false, status: s.todo }],
      },
    ],
    kept: null,
    detail: {
      subject: "离散数学",
      role: s.roleMain("C2"),
      material: null,
      estimate: s.estimatePick,
      hasPrev: false,
      hasNext: false,
    },
    filled: 0,
    total: 1,
    canWrite: false,
    writeLabel: s.write(0),
  };
  return {
    phase: { step: "open", view, candidates: { rows: [], empty: null } },
    busy: false,
    error: null,
    open: vi.fn(),
    select: vi.fn(),
    next: vi.fn(),
    prev: vi.fn(),
    choose: vi.fn(),
    setPractice: vi.fn(),
    practice: null,
    write: vi.fn(),
    close: vi.fn(),
    shelfBooks: vi.fn(async () => []),
    ...overrides,
  };
}

beforeEach(() => {
  routeHook.useMapRoute.mockReset();
  draftsHook.useRouteDrafts.mockReset();
  importHook.useRouteImport.mockReset();
  fillHook.useRouteFill.mockReset();
  routeHook.useMapRoute.mockReturnValue(resource({ status: "ready", value: VIEW }));
  draftsHook.useRouteDrafts.mockReturnValue(drafts());
  importHook.useRouteImport.mockReturnValue(importApi());
  fillHook.useRouteFill.mockReturnValue(fillApi());
});

describe("MapRoute 入口", () => {
  it("loading / error / 空 / 正常 都有导入路线和填资料两个按钮", () => {
    const cases = [
      resource({ status: "loading" }),
      resource({ status: "error", message: "没读出来" }),
      resource({ status: "ready", value: { summary: "", rows: [], empty: true } }),
      resource({ status: "ready", value: VIEW }),
    ];
    for (const current of cases) {
      routeHook.useMapRoute.mockReturnValue(current);
      const { unmount } = render(<MapRoute onAskControl={null} />);
      expect(screen.getByRole("button", { name: s.importButton })).toBeTruthy();
      expect(screen.getByRole("button", { name: s.fillButton })).toBeTruthy();
      unmount();
    }
  });

  it("点导入路线重置并打开弹框", async () => {
    const fake = importApi();
    importHook.useRouteImport.mockReturnValue(fake);
    render(<MapRoute onAskControl={null} />);

    await userEvent.click(screen.getByRole("button", { name: s.importButton }));
    expect(fake.reset).toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("导入接受后关掉导入弹框、打开填资料弹框", async () => {
    const fake = importApi();
    importHook.useRouteImport.mockReturnValue(fake);
    const fill = fillApi();
    fillHook.useRouteFill.mockReturnValue(fill);
    const { rerender } = render(<MapRoute onAskControl={null} />);

    await userEvent.click(screen.getByRole("button", { name: s.importButton }));
    expect(document.querySelector(".bear-ri")).not.toBeNull();

    importHook.useRouteImport.mockReturnValue({ ...fake, phase: { step: "accepted" } });
    rerender(<MapRoute onAskControl={null} />);

    expect(document.querySelector(".bear-ri")).toBeNull();
    expect(fill.open).toHaveBeenCalledTimes(1);
    expect(fill.open).toHaveBeenCalledWith(null);
    expect(screen.getByRole("navigation", { name: s.fillTitle })).toBeTruthy();
  });

  it("导入草稿的提示条：打开核对调 openDraft 并出弹框，丢掉调 onDrop", async () => {
    const fake = importApi();
    importHook.useRouteImport.mockReturnValue(fake);
    const banner: RouteDraftsBanner = {
      slug: "computer-v19",
      kind: "import",
      line: s.bannerImport("计算机知识体系 v19", "12-10"),
      open: s.bannerOpen,
      drop: s.bannerDrop,
    };
    const state = drafts(banner);
    draftsHook.useRouteDrafts.mockReturnValue(state);
    render(<MapRoute onAskControl={null} />);

    expect(screen.getByText(banner.line)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: banner.drop }));
    expect(state.onDrop).toHaveBeenCalledWith("computer-v19");

    await userEvent.click(screen.getByRole("button", { name: banner.open }));
    expect(fake.openDraft).toHaveBeenCalledWith("computer-v19");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("资料草稿的提示条不调 openDraft，接着填打开填资料弹框", async () => {
    const fake = importApi();
    importHook.useRouteImport.mockReturnValue(fake);
    const fill = fillApi();
    fillHook.useRouteFill.mockReturnValue(fill);
    const banner: RouteDraftsBanner = {
      slug: "current-route",
      kind: "fill",
      line: s.bannerFill,
      open: s.bannerContinue,
      drop: s.bannerDrop,
    };
    draftsHook.useRouteDrafts.mockReturnValue(drafts(banner));
    render(<MapRoute onAskControl={null} />);

    await userEvent.click(screen.getByRole("button", { name: banner.open }));
    expect(fake.openDraft).not.toHaveBeenCalled();
    expect(fill.open).toHaveBeenCalledWith(null);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("点填资料调 open(null) 并出现填资料弹框", async () => {
    const fill = fillApi();
    fillHook.useRouteFill.mockReturnValue(fill);
    render(<MapRoute onAskControl={null} />);

    await userEvent.click(screen.getByRole("button", { name: s.fillButton }));
    expect(fill.open).toHaveBeenCalledWith(null);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: s.fillTitle })).toBeTruthy();
  });

  it("点 2 门待填按那一门打开填资料弹框", async () => {
    const fill = fillApi();
    fillHook.useRouteFill.mockReturnValue(fill);
    render(<MapRoute onAskControl={null} />);

    await userEvent.click(screen.getByRole("button", { name: "2 门待填" }));
    expect(fill.open).toHaveBeenCalledWith("C2");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("关掉填资料弹框调 close 且弹框消失", async () => {
    const fill = fillApi();
    fillHook.useRouteFill.mockReturnValue(fill);
    render(<MapRoute onAskControl={null} />);

    await userEvent.click(screen.getByRole("button", { name: s.fillButton }));
    await userEvent.click(screen.getByRole("button", { name: s.close }));
    expect(fill.close).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("warn 行的状态是可点的按钮，其余还是 span", () => {
    render(<MapRoute onAskControl={null} />);

    const warn = screen.getByText("2 门待填");
    expect(warn.tagName).toBe("BUTTON");
    expect(warn.className).toContain("bear-mr-fill");
    expect(screen.getByText("进行中 · 01-12 收尾").tagName).toBe("SPAN");
  });
});
