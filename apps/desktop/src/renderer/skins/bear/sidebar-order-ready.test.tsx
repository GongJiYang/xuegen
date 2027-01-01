import "./test-element-animate.js";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { useContext, useEffect, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { SidebarLayout } from "@shared/sidebar-layout.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { useVaultReloadAll, VaultReloadProvider } from "../../core/board/reload-registry.js";
import type { OpenCourseRow } from "../../core/board/open-courses.js";
import type { SessionGroup } from "../../core/board/session-list.js";
import { strings } from "../../core/strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import type { SessionsView, ShellProps, ToolDescriptor } from "../contract.js";
import { ShellWithSidebar } from "./shell-with-sidebar.js";
import { DomainsSinkContext, type DomainsSink } from "./tiles-context.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));

vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  send: vi.fn(),
  subscribe: () => () => undefined,
}));

const mapMock = vi.hoisted(() => ({ useLearningMap: vi.fn() }));
vi.mock("../../core/map/use-learning-map.js", () => mapMock);

const TOOLS: ToolDescriptor[] = [
  { id: "progress", name: strings.tools.progress, shortcut: "1" },
  { id: "reading", name: strings.tools.reading, shortcut: "2" },
  { id: "cards", name: strings.tools.cards, shortcut: "3" },
  { id: "calendar", name: strings.tools.calendar, shortcut: "4" },
  { id: "skills", name: strings.tools.skills, shortcut: "5" },
];

const CANVASES: CanvasListItem[] = [
  {
    id: "a",
    title: "甲",
    subject: null,
    type: "note",
    created: "2026-12-01T00:00:00.000Z",
    updated: "2026-12-20T09:00:00.000Z",
    worked: "2026-12-20T09:00:00.000Z",
    nodes: 0,
  },
  {
    id: "b",
    title: "乙",
    subject: null,
    type: "note",
    created: "2026-12-02T00:00:00.000Z",
    updated: "2026-12-10T09:00:00.000Z",
    worked: "2026-12-10T09:00:00.000Z",
    nodes: 0,
  },
];

const GROUPS: SessionGroup[] = [
  {
    date: "2026-12-18",
    label: "12-18",
    rows: [
      {
        file: "calc1",
        time: "09:00",
        kind: "course",
        slug: "calc",
        tag: "微积分",
        title: "D1 课",
        question: null,
        count: 1,
        current: false,
      },
    ],
  },
];

const COURSE_ROWS: OpenCourseRow[] = [
  {
    slug: "calc",
    label: "微积分",
    sub: null,
    topic: null,
    tomorrow: null,
    group: "other",
  },
];

const SINK: DomainsSink = {
  domains: [{ id: "math", title: "数学", courses: ["calc"] }],
  open: vi.fn(),
  bookSubjects: {},
};

const EXPECTED = ["canvas:a", "subject:math", "canvas:b"];

function DomainsGate({ sink }: { sink: DomainsSink | null }): null {
  const setDomains = useContext(DomainsSinkContext);
  useEffect(() => {
    if (sink !== null) setDomains?.(sink);
  }, [sink, setDomains]);
  return null;
}

function sessionsFor(ready: boolean, extra: Partial<SessionsView> = {}): SessionsView {
  return {
    open: false,
    onOpenChange: vi.fn(),
    status: ready ? "ready" : "loading",
    groups: ready ? GROUPS : [],
    courses: COURSE_ROWS,
    onPick: vi.fn(),
    onNew: vi.fn(),
    ...extra,
  };
}

function baseProps(overrides: Partial<ShellProps> = {}): ShellProps {
  return {
    children: null,
    tabs: { items: [{ key: "control", label: "总控", active: true, busy: false }], onPick: vi.fn() },
    sessionTitle: null,
    control: null,
    contextUsage: contextUsageView({ tokens: 52_000, contextWindow: 128_000, percent: 40.6 }, false, vi.fn()),
    skins: [{ id: "bear", name: "Bear" }],
    activeSkin: "bear",
    onSelectSkin: vi.fn(),
    bodyFont: "hei",
    onBodyFont: vi.fn(),
    bodyScale: 1,
    onBodyScale: vi.fn(),
    skinOptions: {},
    onSkinOption: vi.fn(),
    onWindowBackground: vi.fn(),
    models: SAMPLE_MODELS,
    currentModel: SAMPLE_MODELS[0] ?? null,
    onSelectModel: vi.fn(),
    thinkingLevel: "medium",
    thinkingLevels: ["low", "medium", "high"],
    onSelectThinking: vi.fn(),
    onNewSession: vi.fn(),
    onOpenSessions: vi.fn(),
    sessions: sessionsFor(true),
    agentStatus: "ready",
    notices: [],
    onDismissNotice: vi.fn(),
    tools: TOOLS,
    activeTool: null,
    onOpenTool: vi.fn(),
    focusMode: false,
    onToggleFocus: vi.fn(),
    onPrompt: vi.fn(),
    panels: SAMPLE_PANELS,
    planbook: null,
    chatOpen: false,
    onToggleChat: vi.fn(),
    ...overrides,
  };
}

function deferred<T>(): { promise: Promise<T>; resolve(value: T): void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

let updates: { op: string; layout: SidebarLayout; remove?: string[] }[];
let writeFails: boolean;

function installClient(canvasList: () => Promise<unknown>): void {
  clientMock.data.mockImplementation(async (request: Record<string, unknown>) => {
    if (request.kind === "canvas.list") return canvasList();
    if (request.kind === "sidebar.read") return { ok: true, data: { layout: null, bad: false } };
    if (request.kind === "sidebar.update") {
      const layout = request.layout as SidebarLayout;
      const remove = request.remove as string[] | undefined;
      updates.push({
        op: request.op as string,
        layout,
        ...(remove === undefined ? {} : { remove }),
      });
      if (writeFails) {
        return { ok: false, code: "invalid-request", error: "画布文件写不进去，看看这个文件夹是不是只读" };
      }
      return { ok: true, data: { layout, bad: false } };
    }
    return { ok: false, code: "unknown", error: `no ${String(request.kind)}` };
  });
}

function ReloadProbe({ reloadRef }: { reloadRef?: { current: (() => void) | null } | undefined }): null {
  const reload = useVaultReloadAll();
  useEffect(() => {
    if (reloadRef !== undefined) reloadRef.current = reload;
  }, [reload, reloadRef]);
  return null;
}

function OrderApp({
  sink,
  sessions,
  tabs,
  reloadRef,
}: {
  sink: DomainsSink | null;
  sessions: SessionsView;
  tabs?: ShellProps["tabs"];
  reloadRef?: { current: (() => void) | null } | undefined;
}): ReactElement {
  return (
    <VaultReloadProvider>
      <ReloadProbe reloadRef={reloadRef} />
      <ShellWithSidebar
        {...baseProps({
          planbook: <DomainsGate sink={sink} />,
          sessions,
          ...(tabs === undefined ? {} : { tabs }),
        })}
      />
    </VaultReloadProvider>
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function rowKeys(container: HTMLElement): (string | null)[] {
  return [...container.querySelectorAll(".bear-side-row")].map((element) => element.getAttribute("data-key"));
}

beforeEach(() => {
  updates = [];
  writeFails = false;
  clientMock.data.mockReset();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("侧栏顺序等到三份数据都到齐", () => {
  it("domains、会话、画布六种先后顺序各一遍：只写一次，内容一样，没有多写的 course: 键", async () => {
    const permutations: ("canvases" | "domains" | "sessions")[][] = [
      ["canvases", "domains", "sessions"],
      ["canvases", "sessions", "domains"],
      ["domains", "canvases", "sessions"],
      ["domains", "sessions", "canvases"],
      ["sessions", "canvases", "domains"],
      ["sessions", "domains", "canvases"],
    ];
    const written: string[][] = [];
    for (const order of permutations) {
      updates = [];
      const canvasList = deferred<{ ok: true; data: CanvasListItem[] }>();
      installClient(() => canvasList.promise);
      let domainsArrived = false;
      let sessionsArrived = false;
      let canvasesArrived = false;
      const view = render(
        <OrderApp sink={null} sessions={sessionsFor(false)} />,
      );
      await settle();
      expect(updates).toHaveLength(0);
      for (const step of order) {
        if (step === "canvases") {
          canvasesArrived = true;
          await act(async () => {
            canvasList.resolve({ ok: true, data: CANVASES });
            await Promise.resolve();
          });
        } else if (step === "domains") {
          domainsArrived = true;
          await act(async () => {
            view.rerender(
              <OrderApp
                sink={domainsArrived ? SINK : null}
                sessions={sessionsFor(sessionsArrived)}
              />,
            );
            await Promise.resolve();
          });
        } else {
          sessionsArrived = true;
          await act(async () => {
            view.rerender(
              <OrderApp
                sink={domainsArrived ? SINK : null}
                sessions={sessionsFor(sessionsArrived)}
              />,
            );
            await Promise.resolve();
          });
        }
        await settle();
        const all = canvasesArrived && domainsArrived && sessionsArrived;
        expect(updates, `${order.join("→")} ${step}`).toHaveLength(all ? 1 : 0);
      }
      expect(updates).toHaveLength(1);
      expect(updates[0]?.op).toBe("seed");
      expect(updates[0]?.layout.loose).toEqual(EXPECTED);
      expect(updates[0]?.layout.loose.some((key) => key === "course:calc")).toBe(false);
      written.push(updates[0]!.layout.loose);
      view.unmount();
    }
    expect(written.every((keys) => JSON.stringify(keys) === JSON.stringify(EXPECTED))).toBe(true);
  });

  it("App 的科目先到、外壳的 domains 后到：这段时间不写、不列课程代号", async () => {
    installClient(async () => ({ ok: true, data: CANVASES }));
    const view = render(<OrderApp sink={null} sessions={sessionsFor(true)} />);
    await settle();
    expect(updates).toHaveLength(0);
    expect(view.container.querySelector('.bear-side-row[data-key="course:calc"]')).toBeNull();
    expect(view.container.querySelector('.bear-side-row[data-key="subject:math"]')).toBeNull();
    await act(async () => {
      view.rerender(<OrderApp sink={SINK} sessions={sessionsFor(true)} />);
      await Promise.resolve();
    });
    await settle();
    expect(updates).toHaveLength(1);
    expect(view.container.querySelector('.bear-side-row[data-key="course:calc"]')).toBeNull();
    await waitFor(() =>
      expect(view.container.querySelector('.bear-side-row[data-key="subject:math"]')).not.toBeNull(),
    );
  });

  it("第一次写的顺序等于旧排序算出来的；之后时间、今天有课变了，顺序不变", async () => {
    installClient(async () => ({ ok: true, data: CANVASES }));
    const reloadRef = { current: null as (() => void) | null };
    const view = render(<OrderApp sink={SINK} sessions={sessionsFor(true)} reloadRef={reloadRef} />);
    await settle();
    expect(updates).toHaveLength(1);
    expect(updates[0]?.layout.loose).toEqual(EXPECTED);
    expect(rowKeys(view.container)).toEqual(EXPECTED);

    const changedCanvases = CANVASES.map((item) =>
      item.id === "a"
        ? { ...item, worked: "2026-12-01T09:00:00.000Z", updated: "2026-12-01T09:00:00.000Z" }
        : { ...item, worked: "2026-12-30T09:00:00.000Z", updated: "2026-12-30T09:00:00.000Z" },
    );
    clientMock.data.mockImplementation(async (request: Record<string, unknown>) => {
      if (request.kind === "canvas.list") return { ok: true, data: changedCanvases };
      if (request.kind === "sidebar.read") return { ok: true, data: { layout: updates[0]!.layout, bad: false } };
      if (request.kind === "sidebar.update") {
        updates.push({ op: request.op as string, layout: request.layout as SidebarLayout });
        return { ok: true, data: { layout: request.layout, bad: false } };
      }
      return { ok: false, code: "unknown", error: "no" };
    });
    await act(async () => {
      view.rerender(
        <OrderApp
          sink={SINK}
          sessions={sessionsFor(true)}
          reloadRef={reloadRef}
          tabs={{
            items: [
              { key: "control", label: "总控", active: true, busy: false },
              { key: "course:calc", label: "微积分 D1", active: false, busy: false },
            ],
            onPick: vi.fn(),
          }}
        />,
      );
      await Promise.resolve();
    });
    await act(async () => {
      reloadRef.current?.();
      await Promise.resolve();
    });
    await settle();
    expect(rowKeys(view.container)).toEqual(EXPECTED);
    expect(updates).toHaveLength(1);
  });

  it("写失败：这次运行里顺序固定，只试一次", async () => {
    writeFails = true;
    installClient(async () => ({ ok: true, data: CANVASES }));
    const reloadRef = { current: null as (() => void) | null };
    const view = render(<OrderApp sink={SINK} sessions={sessionsFor(true)} reloadRef={reloadRef} />);
    await settle();
    expect(updates).toHaveLength(1);
    expect(rowKeys(view.container)).toEqual(EXPECTED);
    const changedCanvases = CANVASES.map((item) =>
      item.id === "a"
        ? { ...item, worked: "2026-12-01T09:00:00.000Z", updated: "2026-12-01T09:00:00.000Z" }
        : { ...item, worked: "2026-12-30T09:00:00.000Z", updated: "2026-12-30T09:00:00.000Z" },
    );
    clientMock.data.mockImplementation(async (request: Record<string, unknown>) => {
      if (request.kind === "canvas.list") return { ok: true, data: changedCanvases };
      if (request.kind === "sidebar.read") return { ok: true, data: { layout: null, bad: false } };
      if (request.kind === "sidebar.update") {
        updates.push({ op: request.op as string, layout: request.layout as SidebarLayout });
        return { ok: false, code: "invalid-request", error: "画布文件写不进去，看看这个文件夹是不是只读" };
      }
      return { ok: false, code: "unknown", error: "no" };
    });
    await act(async () => {
      view.rerender(
        <OrderApp
          sink={SINK}
          sessions={sessionsFor(true)}
          reloadRef={reloadRef}
          tabs={{
            items: [
              { key: "control", label: "总控", active: true, busy: false },
              { key: "course:calc", label: "微积分 D1", active: false, busy: false },
            ],
            onPick: vi.fn(),
          }}
        />,
      );
      await Promise.resolve();
    });
    await act(async () => {
      reloadRef.current?.();
      await Promise.resolve();
    });
    await settle();
    expect(updates).toHaveLength(1);
    expect(rowKeys(view.container)).toEqual(EXPECTED);
  });
});
