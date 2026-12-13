import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RouteView } from "../../core/map/route-view.js";
import type { RouteDraftsBanner, RouteDraftsState } from "../../core/route-import/use-route-drafts.js";
import type { RouteImport } from "../../core/route-import/use-route-import.js";
import { routeImportStrings as s } from "../../core/route-import/strings.js";
import { MapRoute } from "./map-route.js";

const routeHook = vi.hoisted(() => ({ useMapRoute: vi.fn() }));
const draftsHook = vi.hoisted(() => ({ useRouteDrafts: vi.fn() }));
const importHook = vi.hoisted(() => ({ useRouteImport: vi.fn() }));

vi.mock("../../core/map/use-map-route.js", () => routeHook);
vi.mock("../../core/route-import/use-route-drafts.js", () => draftsHook);
vi.mock("../../core/route-import/use-route-import.js", () => importHook);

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

beforeEach(() => {
  routeHook.useMapRoute.mockReset();
  draftsHook.useRouteDrafts.mockReset();
  importHook.useRouteImport.mockReset();
  routeHook.useMapRoute.mockReturnValue(resource({ status: "ready", value: VIEW }));
  draftsHook.useRouteDrafts.mockReturnValue(drafts());
  importHook.useRouteImport.mockReturnValue(importApi());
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

  it("资料草稿的提示条不调 openDraft", async () => {
    const fake = importApi();
    importHook.useRouteImport.mockReturnValue(fake);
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
