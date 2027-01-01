// 接线：侧栏科目名字 → 页面 subject → Shell 的 planbook 换成 SubjectPage；
// 科目页右上角是「问这门课」（点了打开这一科的问答会话），别的页仍是「和总控聊」。
import "./test-element-animate.js";
import { useContext, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { CANVAS_TYPES } from "@shared/canvas-types.js";
import { emptyCanvasDoc } from "@shared/canvas-doc.js";
import type { DataResultFor } from "@shared/data-protocol.js";
import type { Folder } from "../../core/nav/folders.js";
import type * as foldersModule from "../../core/nav/folders.js";
import type { ShellProps } from "../contract.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { askStrings } from "../../core/domain/ask-strings.js";
import { navStrings } from "../../core/nav/strings.js";
import { learningStrings } from "../../core/learning/strings.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { strings } from "../../core/strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import { DomainsSinkContext, type DomainsSink } from "./tiles-context.js";
import { AskIntro } from "./ask-intro.js";
import { ShellWithSidebar } from "./shell-with-sidebar.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  subscribe: () => () => undefined,
}));

const SUBJECT: Folder = {
  key: "subject:discrete-math",
  name: "离散数学",
  custom: false,
  rows: [],
  today: null,
  dot: "none",
  waiting: false,
};

const SESSIONS: Folder = {
  key: "other",
  name: "其他",
  custom: false,
  rows: [
    {
      file: "other.md",
      title: "另一个会话",
      time: "09:00",
      current: true,
      lesson: null,
      date: "12-22",
      day: "2026-12-22",
      topic: "",
      busy: false,
    },
  ],
  today: null,
  dot: "none",
  waiting: false,
};

vi.mock("../../core/nav/folders.js", async (importOriginal) => {
  const actual = await importOriginal<typeof foldersModule>();
  return { ...actual, buildFolders: () => [SUBJECT, SESSIONS] };
});

vi.mock("./subject-page.js", () => ({
  SubjectPage: (props: { subjectId: string; startTab?: string }) => (
    <div className="fake-subject-page" data-id={props.subjectId} data-tab={props.startTab ?? ""} />
  ),
}));

let listItems: CanvasListItem[];
let openSubjectResult: (subject: string) => Promise<DataResultFor<"canvas.openSubject">>;
let canvasListResult: () => Promise<DataResultFor<"canvas.list">>;

function deferred<T>(): { promise: Promise<T>; resolve(value: T): void } {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function titleWithType(title: string, type: CanvasListItem["type"] = "note"): string {
  const name = CANVAS_TYPES.find((entry) => entry.id === type)?.name ?? type;
  return `${title} · ${name}`;
}

function homeItem(
  subject: string,
  id: string,
  title: string,
  over: Partial<CanvasListItem> = {},
): CanvasListItem {
  return {
    id,
    title,
    subject,
    type: "note",
    created: "2026-01-01T00:00:00.000Z",
    updated: "2026-12-22T09:00:00.000Z",
    worked: "2026-12-22T09:00:00.000Z",
    nodes: 0,
    home: true,
    ...over,
  };
}

beforeEach(() => {
  listItems = [];
  openSubjectResult = () => Promise.resolve({ ok: true, data: { canvasId: "home-1", title: "离散数学", created: false } });
  canvasListResult = () => Promise.resolve({ ok: true, data: listItems });
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return canvasListResult();
    if (kind === "canvas.openSubject") return openSubjectResult(request.subject as string);
    if (kind === "canvas.read") {
      return Promise.resolve({
        ok: true,
        data: emptyCanvasDoc({ title: "画布", subject: null, now: "2026-12-22T09:00:00.000Z" }),
      });
    }
    return Promise.resolve({ ok: false, code: "unknown", error: `no handler ${kind}` });
  });
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const tabs = { items: [{ key: "control", label: "总控", active: true, busy: false }], onPick: vi.fn() };

/** A planbook that hands the shell the subject sink, the way 总控's panel does. */
function SinkPlanbook({ sink }: { sink: DomainsSink }): null {
  const setDomains = useContext(DomainsSinkContext);
  useEffect(() => {
    setDomains?.(sink);
  }, [setDomains, sink]);
  return null;
}

function props(overrides: Partial<ShellProps> = {}): ShellProps {
  return {
    children: null,
    tabs,
    sessionTitle: null,
    control: { mood: "idle" },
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
    sessions: {
      open: false,
      onOpenChange: vi.fn(),
      status: "ready",
      groups: [],
      onPick: vi.fn(),
      onNew: vi.fn(),
    },
    agentStatus: "ready",
    notices: [],
    onDismissNotice: vi.fn(),
    tools: [{ id: "progress", name: strings.tools.progress, shortcut: "1" }],
    activeTool: null,
    onOpenTool: vi.fn(),
    focusMode: false,
    onToggleFocus: vi.fn(),
    onPrompt: vi.fn(),
    panels: SAMPLE_PANELS,
    planbook: <div className="fake-planbook" />,
    chatOpen: false,
    onToggleChat: vi.fn(),
    ...overrides,
  };
}

describe("ShellWithSidebar 科目页", () => {
  it("点侧栏科目名字打开这科的画布，从画布右上角「科目资料」进科目页", async () => {
    const sink: DomainsSink = {
      domains: [{ id: "discrete-math", title: "离散数学" }],
      open: vi.fn(),
      bookSubjects: {},
    };
    openSubjectResult = (subject) => {
      listItems = [homeItem(subject, "home-1", "离散数学")];
      return Promise.resolve({ ok: true, data: { canvasId: "home-1", title: "离散数学", created: true } });
    };
    const { container } = render(
      <ShellWithSidebar {...props({ planbook: <SinkPlanbook sink={sink} /> })} />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await waitFor(() => expect(container.querySelector(".bear-title")?.textContent).toContain("离散数学"));
    expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.openSubject", subject: "discrete-math" }));
    expect(screen.getByRole("button", { name: subjectStrings.materialsTop })).toBeTruthy();
    expect(screen.queryByRole("button", { name: learningStrings.returnChat })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: subjectStrings.materialsTop }));
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("subject");
    expect(container.querySelector(".fake-subject-page")?.getAttribute("data-id")).toBe("discrete-math");
    expect(container.querySelector(".fake-planbook")).toBeNull();
    expect(container.querySelector(".bear-title")?.textContent).toContain("离散数学 · 科目资料");
    expect(screen.queryByRole("button", { name: "问这门课" })).toBeNull();
    expect(screen.queryByRole("button", { name: /上下文/ })).toBeNull();
    expect(screen.getByRole("button", { name: subjectStrings.backToCanvas })).toBeTruthy();
  });

  it("侧栏科目行的「⋯」→「科目资料」直接打开科目页", async () => {
    const { container } = render(<ShellWithSidebar {...props()} />);
    await screen.findByTitle("离散数学 · 书籍学习");
    await userEvent.click(screen.getByRole("button", { name: `${canvasStrings.moreActions("离散数学")}` }));
    await userEvent.click(await screen.findByRole("menuitem", { name: subjectStrings.materialsTop }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("subject"));
    expect(container.querySelector(".fake-subject-page")?.getAttribute("data-id")).toBe("discrete-math");
  });

  it("科目资料页点「回到画布」打开这科已有画布，不走新建", async () => {
    const sink: DomainsSink = {
      domains: [{ id: "discrete-math", title: "离散数学" }],
      open: vi.fn(),
      bookSubjects: {},
    };
    openSubjectResult = (subject) => {
      listItems = [homeItem(subject, "home-1", "离散数学")];
      return Promise.resolve({ ok: true, data: { canvasId: "home-1", title: "离散数学", created: true } });
    };
    const { container } = render(
      <ShellWithSidebar {...props({ planbook: <SinkPlanbook sink={sink} /> })} />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await userEvent.click(screen.getByRole("button", { name: subjectStrings.materialsTop }));
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("subject");
    expect(container.querySelector(".bear-title")?.textContent).toContain("离散数学 · 科目资料");
    expect(screen.queryByRole("button", { name: /上下文/ })).toBeNull();
    const before = clientMock.data.mock.calls.filter(
      (call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.openSubject",
    ).length;
    await userEvent.click(screen.getByRole("button", { name: subjectStrings.backToCanvas }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("home-1");
    expect(
      clientMock.data.mock.calls.filter(
        (call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.openSubject",
      ).length,
    ).toBe(before);
  });

  it("科目资料页点「回到画布」时还没有画布就新建并打开", async () => {
    const sink: DomainsSink = {
      domains: [{ id: "discrete-math", title: "离散数学" }],
      open: vi.fn(),
      bookSubjects: {},
    };
    openSubjectResult = (subject) => {
      listItems = [homeItem(subject, "new-canvas", "离散数学")];
      return Promise.resolve({ ok: true, data: { canvasId: "new-canvas", title: "离散数学", created: true } });
    };
    const { container } = render(
      <ShellWithSidebar
        {...props({
          planbook: <SinkPlanbook sink={sink} />,
          children: (
            <AskIntro
              title="离散数学"
              subjectId="discrete-math"
              scope={null}
              suggestions={[]}
              empty={false}
              onAsk={vi.fn()}
            />
          ),
        })}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: askStrings.concepts }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("subject"));
    expect(clientMock.data.mock.calls.some((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.openSubject")).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: subjectStrings.backToCanvas }));
    expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.openSubject", subject: "discrete-math" }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("new-canvas");
  });

  it("计划本页右上角仍是「和总控聊」", async () => {
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(container.querySelector<HTMLButtonElement>('[aria-label^="计划本"]')!);
    expect(screen.getByRole("button", { name: strings.planbook.chatShow })).toBeTruthy();
    expect(screen.queryByRole("button", { name: subjectStrings.backToCanvas })).toBeNull();
  });

  it("会话页里「知识点表 →」跳到科目页的知识点页签", async () => {
    const { container } = render(
      <ShellWithSidebar
        {...props({
          children: (
            <AskIntro
              title="离散数学"
              subjectId="discrete-math"
              scope={null}
              suggestions={[]}
              empty={false}
              onAsk={vi.fn()}
            />
          ),
        })}
      />,
    );
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: askStrings.concepts }));
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("subject");
    expect(container.querySelector(".fake-subject-page")?.getAttribute("data-tab")).toBe("concepts");
  });

  it("打开失败留在原来那页并提示原因，再点一次能重试", async () => {
    let attempts = 0;
    openSubjectResult = (subject) => {
      attempts += 1;
      if (attempts === 1) {
        return Promise.resolve({ ok: false, code: "invalid-request", error: "写坏了" });
      }
      listItems = [homeItem(subject, "home-1", "离散数学")];
      return Promise.resolve({ ok: true, data: { canvasId: "home-1", title: "离散数学", created: false } });
    };
    const { container } = render(<ShellWithSidebar {...props()} />);
    const subject = container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!;
    await userEvent.click(subject);
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain("这科的画布打不开：写坏了");
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBeNull();
    await userEvent.click(subject);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    expect(attempts).toBe(2);
  });

  it("看科目画布时这一科名字高亮，去别的页不高亮", async () => {
    listItems = [homeItem("discrete-math", "home-1", "离散数学")];
    const sink: DomainsSink = {
      domains: [{ id: "discrete-math", title: "离散数学" }],
      open: vi.fn(),
      bookSubjects: {},
    };
    const { container } = render(
      <ShellWithSidebar {...props({ planbook: <SinkPlanbook sink={sink} /> })} />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    expect(container.querySelector('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')?.getAttribute("aria-current")).toBe("page");
    await userEvent.click(container.querySelector<HTMLButtonElement>('[aria-label^="计划本"]')!);
    expect(container.querySelector('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')?.getAttribute("aria-current")).toBeNull();
  });

  it("侧栏收起时正在看的科目所在领域块高亮，到科目资料页仍高亮", async () => {
    window.localStorage.setItem("xuegen.sidebar.collapsed", "1");
    listItems = [homeItem("discrete-math", "home-1", "离散数学")];
    const sink: DomainsSink = {
      domains: [{ id: "discrete-math", title: "离散数学" }],
      open: vi.fn(),
      bookSubjects: {},
    };
    const { container } = render(
      <ShellWithSidebar {...props({ planbook: <SinkPlanbook sink={sink} /> })} />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    const tile = (): HTMLElement => container.querySelector<HTMLElement>(".bear-side-tile")!;
    await userEvent.click(tile());
    const dialog = await screen.findByRole("dialog", { name: navStrings.unclassified });
    await userEvent.click(dialog.querySelector<HTMLButtonElement>(".bear-side-row-main")!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await waitFor(() => expect(tile().classList.contains("is-on")).toBe(true));
    expect(tile().getAttribute("aria-current")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: subjectStrings.materialsTop }));
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("subject");
    await waitFor(() => expect(tile().classList.contains("is-on")).toBe(true));
    expect(tile().getAttribute("aria-current")).toBeNull();
  });

  it("会话页点甲科，结果没回来时点另一个会话，晚到的结果不把人拉走", async () => {
    const pending = deferred<DataResultFor<"canvas.openSubject">>();
    openSubjectResult = () => pending.promise;
    const onPick = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...props({ sessions: { ...props().sessions, groups: [], onPick } })}
      />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!);
    expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.openSubject", subject: "discrete-math" }));
    await userEvent.click(screen.getByTitle("另一个会话"));
    expect(onPick).toHaveBeenCalledWith("other.md");
    await act(async () => {
      pending.resolve({ ok: true, data: { canvasId: "home-1", title: "离散数学", created: false } });
      await pending.promise;
    });
    expect(onPick).toHaveBeenCalledWith("other.md");
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBeNull();
    expect(clientMock.data.mock.calls.some((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.read")).toBe(false);
  });

  it("会话页点甲科，结果没回来时点总控，晚到的结果不把人拉走", async () => {
    const pending = deferred<DataResultFor<"canvas.openSubject">>();
    openSubjectResult = () => pending.promise;
    const onPick = vi.fn();
    const courseTabs = {
      items: [
        { key: "control", label: "总控", active: false, busy: false },
        { key: "course:ctm", label: "CTM", active: true, busy: false },
      ],
      onPick,
    };
    const { container } = render(
      <ShellWithSidebar {...props({ tabs: courseTabs, sessionTitle: "CTM" })} />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!);
    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-rail [aria-label^="总控"]')!);
    expect(onPick).toHaveBeenCalledWith("control");
    await act(async () => {
      pending.resolve({ ok: true, data: { canvasId: "home-1", title: "离散数学", created: false } });
      await pending.promise;
    });
    expect(onPick).toHaveBeenCalledWith("control");
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBeNull();
    expect(clientMock.data.mock.calls.some((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.read")).toBe(false);
  });

  it("画布页列表还没读到时点甲科，列表先到、结果后到仍打开甲科画布", async () => {
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    const list = deferred<DataResultFor<"canvas.list">>();
    canvasListResult = () => list.promise;
    const open = deferred<DataResultFor<"canvas.openSubject">>();
    openSubjectResult = () => open.promise;
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!);
    expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.openSubject", subject: "discrete-math" }));
    listItems = [{ id: "own-1", title: "自己的", subject: null, type: "note", created: "2026-01-01T00:00:00.000Z", updated: "2026-12-22T09:00:00.000Z", worked: "2026-12-22T09:00:00.000Z", nodes: 0 }];
    await act(async () => {
      list.resolve({ ok: true, data: listItems });
      await list.promise;
    });
    await screen.findByTitle(titleWithType("自己的"));
    await act(async () => {
      open.resolve({ ok: true, data: { canvasId: "home-1", title: "离散数学", created: false } });
      await open.promise;
    });
    await waitFor(() => expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("home-1"));
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "canvas.read", id: "home-1" });
  });

  it("一科有两张 home 画布时点科目名打开 created 早的那张，多出的在「画布」组并按自己建的画布处理", async () => {
    listItems = [
      homeItem("discrete-math", "late", "晚", {
        created: "2026-02-01T00:00:00.000Z",
        updated: "2026-03-01T00:00:00.000Z",
      }),
      homeItem("discrete-math", "early", "早", {
        created: "2026-01-01T00:00:00.000Z",
        updated: "2026-01-02T00:00:00.000Z",
      }),
    ];
    const sink: DomainsSink = {
      domains: [{ id: "discrete-math", title: "离散数学" }],
      open: vi.fn(),
      bookSubjects: {},
    };
    const { container } = render(
      <ShellWithSidebar {...props({ planbook: <SinkPlanbook sink={sink} /> })} />,
    );
    await screen.findByTitle(titleWithType("晚"));
    expect(container.querySelector('.bear-side-row[data-key="canvas:late"]')).not.toBeNull();
    expect(container.querySelector('.bear-side-row[data-key="canvas:early"]')).toBeNull();
    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!);
    await waitFor(() => expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("early"));
    expect(clientMock.data.mock.calls.some((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.openSubject")).toBe(false);
    await waitFor(() => expect(container.querySelector(".bear-title")?.textContent).toContain("离散数学"));
    expect(container.querySelector(".bear-canvas-page-title")).toBeNull();
    await userEvent.click(screen.getByTitle(titleWithType("晚")));
    await waitFor(() => expect(container.querySelector(".bear-title")?.textContent).toContain(canvasStrings.groupTitle));
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("late");
    await waitFor(() => expect(container.querySelector(".bear-canvas-page-title")).not.toBeNull());
    expect(container.querySelector(".bear-canvas-title-btn")).not.toBeNull();
    expect(screen.getByRole("button", { name: learningStrings.returnChat })).toBeTruthy();
    expect(screen.queryByRole("button", { name: subjectStrings.materialsTop })).toBeNull();
    expect(container.querySelector('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')?.getAttribute("aria-current")).toBeNull();
  });
});
