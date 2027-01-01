// ShellWithSidebar：普通模式多一条侧栏并把标签移进去，专注模式照旧。
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useContext, useEffect, type ReactElement } from "react";
import { ShellWithSidebar } from "./shell-with-sidebar.js";
import { Thread } from "./slots.js";
import type { ShellProps, ToolDescriptor } from "../contract.js";
import type { PinBoard } from "../../core/chat/pin-board.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { strings } from "../../core/strings.js";
import { navStrings } from "../../core/nav/strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import { CourseLessonContext, CourseSubjectContext, DomainsSinkContext, type DomainsSink } from "./tiles-context.js";
import * as client from "../../core/client.js";
import type { AgentToHostMessage } from "@shared/protocol.js";

const mapMock = vi.hoisted(() => ({ useLearningMap: vi.fn() }));
vi.mock("../../core/map/use-learning-map.js", () => mapMock);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const TOOLS: ToolDescriptor[] = [
  { id: "progress", name: strings.tools.progress, shortcut: "1" },
  { id: "reading", name: strings.tools.reading, shortcut: "2" },
  { id: "cards", name: strings.tools.cards, shortcut: "3" },
  { id: "calendar", name: strings.tools.calendar, shortcut: "4" },
  { id: "skills", name: strings.tools.skills, shortcut: "5" },
];

const tabs = {
  items: [{ key: "control", label: "总控", active: true, busy: false }],
  onPick: vi.fn(),
};

function baseProps(overrides: Partial<ShellProps> = {}): ShellProps {
  return {
    children: null,
    tabs,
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

function DomainsGate({ sink }: { sink: DomainsSink | null }): null {
  const setDomains = useContext(DomainsSinkContext);
  useEffect(() => {
    if (sink !== null) setDomains?.(sink);
  }, [sink, setDomains]);
  return null;
}

describe("ShellWithSidebar", () => {
  it("专注模式不显示侧栏", () => {
    const { container } = render(<ShellWithSidebar {...baseProps({ focusMode: true })} />);
    expect(container.querySelector(".bear-side")).toBeNull();
  });

  it("普通模式有侧栏，标签移进侧栏后标题栏不再有标签条", () => {
    const { container } = render(<ShellWithSidebar {...baseProps()} />);
    expect(container.querySelector(".bear-app")).not.toBeNull();
    expect(container.querySelector(".bear-side")).not.toBeNull();
    expect(container.querySelector(".bear-tabsbar")).toBeNull();
  });

  it("总控会话时标题就叫「今天」，且头像只留侧栏那一个", () => {
    const { container } = render(
      <ShellWithSidebar {...baseProps({ control: { mood: "idle" }, sessionTitle: "计划本" })} />,
    );
    const title = container.querySelector(".bear-title");
    if (title === null) throw new Error("title bar has no title");
    expect(title.textContent).toContain(navStrings.today);
    expect(title.textContent).not.toContain(navStrings.planbook);
    expect(container.querySelector(".bear-title .bear-bot")).toBeNull();
  });

  it("课程会话在后台回答时，侧栏今天那一行亮呼吸点", () => {
    let listener: ((event: AgentToHostMessage) => void) | null = null;
    vi.spyOn(client, "subscribe").mockImplementation((next) => {
      listener = next;
      return () => {
        listener = null;
      };
    });
    const courseTabs = {
      items: [
        { key: "control", label: "总控", active: true, busy: false },
        { key: "course:ctm", label: "CTM", active: false, busy: false },
      ],
      onPick: vi.fn(),
    };
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          tabs: courseTabs,
          control: { mood: "idle" },
          planbook: <DomainsGate sink={{ domains: [], open: vi.fn(), bookSubjects: {} }} />,
          sessions: {
            open: false,
            onOpenChange: vi.fn(),
            status: "ready",
            groups: [],
            courseFiles: { ctm: "/sessions/ctm.jsonl" },
            onPick: vi.fn(),
            onNew: vi.fn(),
          },
        })}
      />,
    );
    act(() => {
      listener?.({ type: "busy-sessions", sessionFiles: ["/sessions/ctm.jsonl"] });
    });
    const row = container.querySelector('.bear-side-row[data-key="course:ctm"]');
    expect(row?.querySelector(".bear-side-pulse")?.getAttribute("aria-label")).toBe(navStrings.busy);
  });

  it("外壳的 domains 还没到时先不列课程的英文代号；到了以后旧对话找得到", async () => {
    const courseTabs = {
      items: [
        { key: "control", label: "总控", active: true, busy: false },
        { key: "course:ctm", label: "CTM", active: false, busy: false },
      ],
      onPick: vi.fn(),
    };
    const sessions = {
      open: false,
      onOpenChange: vi.fn(),
      status: "ready" as const,
      groups: [],
      courseFiles: { ctm: "/sessions/ctm.jsonl" },
      onPick: vi.fn(),
      onNew: vi.fn(),
    };
    const loading = render(
      <ShellWithSidebar {...baseProps({ tabs: courseTabs, planbook: <DomainsGate sink={null} />, sessions })} />,
    );
    expect(loading.container.querySelector('.bear-side-row[data-key="course:ctm"]')).toBeNull();
    loading.rerender(
      <ShellWithSidebar
        {...baseProps({
          tabs: courseTabs,
          planbook: <DomainsGate sink={{ domains: [], open: vi.fn(), bookSubjects: {} }} />,
          sessions,
        })}
      />,
    );
    await waitFor(() =>
      expect(loading.container.querySelector('.bear-side-row[data-key="course:ctm"]')).not.toBeNull(),
    );
  });

  it("课程会话时标题用传入的 sessionTitle", () => {
    const courseTabs = {
      items: [
        { key: "control", label: "总控", active: false, busy: false },
        { key: "course:ctm", label: "CTM", active: true, busy: false },
      ],
      onPick: vi.fn(),
    };
    const { container } = render(
      <ShellWithSidebar {...baseProps({ tabs: courseTabs, sessionTitle: "CTM 7 周", control: { mood: "idle" } })} />,
    );
    const title = container.querySelector(".bear-title");
    if (title === null) throw new Error("title bar has no title");
    expect(title.textContent).toContain("CTM 7 周");
    expect(title.textContent).not.toContain(navStrings.today);
  });
});

/**
 * 页面化（总控改版 2/7）：侧栏选中某一页后，Shell 收起聊天栏，只画这一页，
 * 标题栏改成页名；课程会话里选页先切回总控。
 */
describe("ShellWithSidebar 页面化", () => {
  it("点「计划本」后标题栏是「计划本」，聊天栏收起", async () => {
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          control: { mood: "idle" },
          planbook: <div className="fake-planbook" />,
        })}
      />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>(`[aria-label^="${navStrings.planbook}"]`)!);
    const title = container.querySelector(".bear-title");
    if (title === null) throw new Error("title bar has no title");
    expect(title.textContent).toContain(navStrings.planbook);
    const chat = container.querySelector(".bear-pb-chat");
    expect(chat).not.toBeNull();
    expect(chat?.hasAttribute("hidden")).toBe(true);
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("planbook");
  });

  it("点侧栏「地图」后出现地图页", async () => {
    mapMock.useLearningMap.mockReturnValue({
      state: { status: "ready", value: { summary: "地图摘要", now: [], lanes: [] } },
      reload: vi.fn(),
      mutate: vi.fn(),
    });
    const { container } = render(
      <ShellWithSidebar {...baseProps({ control: { mood: "idle" } })} />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>(`[aria-label^="${navStrings.map}"]`)!);
    expect(container.querySelector(".bear-map")).not.toBeNull();
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("map");
  });

  it("课程会话里点「书房」先切回总控", async () => {
    const courseTabs = {
      items: [
        { key: "control", label: "总控", active: false, busy: false },
        { key: "course:ctm", label: "CTM", active: true, busy: false },
      ],
      onPick: vi.fn(),
    };
    const { container } = render(<ShellWithSidebar {...baseProps({ tabs: courseTabs, sessionTitle: "CTM" })} />);
    await userEvent.click(container.querySelector<HTMLButtonElement>(`[aria-label^="${navStrings.shelf}"]`)!);
    expect(courseTabs.onPick).toHaveBeenCalledWith("control");
  });

  it("书房页只画总控的书房块，不再接一遍读书面板", async () => {
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          control: { mood: "idle" },
          planbook: <div className="fake-planbook" />,
        })}
      />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>(`[aria-label^="${navStrings.shelf}"]`)!);
    expect(container.querySelector(".fake-planbook")).not.toBeNull();
    expect(container.querySelector(".bear-read")).toBeNull();
  });

  it("书房页不再接「书单」小标题和重复的读书面板（shelf-1206 ①）", async () => {
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          control: { mood: "idle" },
          planbook: <div className="fake-planbook" />,
        })}
      />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>(`[aria-label^="${navStrings.shelf}"]`)!);
    expect(container.querySelector(".fake-planbook")).not.toBeNull();
    expect(container.querySelector(".bear-page-sub")).toBeNull();
    expect(container.querySelector(".bear-read")).toBeNull();
  });

  it("点侧栏「回收站」后出现回收站页，标题是「回收站」", async () => {
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          control: { mood: "idle" },
          planbook: <div className="fake-planbook" />,
        })}
      />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>('[title="回收站"]')!);
    const title = container.querySelector(".bear-title");
    if (title === null) throw new Error("title bar has no title");
    expect(title.textContent).toContain("回收站");
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("trash");
    expect(container.querySelector(".fake-planbook")).toBeNull();
  });

  it("每日必做页画总控面板的 routine 块，标题是「每日必做」", async () => {
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          control: { mood: "idle" },
          planbook: <div className="fake-planbook" />,
        })}
      />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>(`[aria-label^="${navStrings.routine}"]`)!);
    const title = container.querySelector(".bear-title");
    if (title === null) throw new Error("title bar has no title");
    expect(title.textContent).toContain(navStrings.routine);
    expect(container.querySelector(".fake-planbook")).not.toBeNull();
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("routine");
    expect(container.querySelector("#bear-cp-cards")).toBeNull();
  });
});

/** 总控改版 3/7 ①：今天页带 data-today，切到计划本页就没有。 */
describe("ShellWithSidebar 今天页标记", () => {
  it("今天页 .bear-app 有 data-today", () => {
    const { container } = render(
      <ShellWithSidebar {...baseProps({ control: { mood: "idle" }, planbook: <div className="fake-planbook" /> })} />,
    );
    expect(container.querySelector(".bear-app")?.hasAttribute("data-today")).toBe(true);
  });

  it("计划本页没有 data-today", async () => {
    const { container } = render(
      <ShellWithSidebar {...baseProps({ control: { mood: "idle" }, planbook: <div className="fake-planbook" /> })} />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>(`[aria-label^="${navStrings.planbook}"]`)!);
    expect(container.querySelector(".bear-app")?.hasAttribute("data-today")).toBe(false);
  });
});

/** 侧栏页里打开别的会话后，侧栏当前页要自动回到会话页。 */
describe("ShellWithSidebar 跟随会话", () => {
  it("侧栏页打开别的会话后回到会话页", async () => {
    const todayTabs = {
      items: [{ key: "control", label: "总控", active: true, busy: false }],
      onPick: vi.fn(),
    };
    const { container, rerender } = render(
      <ShellWithSidebar
        {...baseProps({
          tabs: todayTabs,
          control: { mood: "idle" },
          planbook: <div className="fake-planbook" />,
        })}
      />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>(`[aria-label^="${navStrings.shelf}"]`)!);
    expect(container.querySelector('.bear-app[data-page="shelf"]')).not.toBeNull();

    const courseTabs = {
      items: [
        { key: "control", label: "总控", active: false, busy: false },
        { key: "course:x", label: "离散", active: true, busy: false },
      ],
      onPick: vi.fn(),
    };
    rerender(
      <ShellWithSidebar
        {...baseProps({
          tabs: courseTabs,
          control: { mood: "idle" },
          planbook: <div className="fake-planbook" />,
        })}
      />,
    );
    expect(container.querySelector(".bear-app")?.hasAttribute("data-page")).toBe(false);
  });
});

/**
 * 上课布局 2/2：学习栏从对话卡里挪到 .bear-app 的第三列。外壳组件自己
 * 不知道 pin / 答题栏，所以这里把 Thread 作为 children 传进去验证接线。
 */
const STUDY_TABS = {
  items: [
    { key: "control", label: "总控", active: false, busy: false },
    { key: "course:ctm", label: "CTM", active: true, busy: false },
  ],
  onPick: vi.fn(),
};

const STUDY_PIN: PinBoard = {
  defs: { title: "今日要点", items: [{ term: "量词顺序", body: "写在前面的先定。" }], messageId: "a1" },
  questions: { items: ["第一题"], messageId: "a2" },
};

function thread(): ReactElement {
  return (
    <Thread
      termReader={null}
      header={null}
      older={null}
      messages={[]}
      thinking={false}
      noModels={false}
      modelsReason={null}
      intro={null}
      systemNotes={[]}
      activity={null}
      pin={STUDY_PIN}
      renderMessage={() => null}
    />
  );
}

describe("ShellWithSidebar 学习栏第三列", () => {
  it("有学习栏时渲染进 .bear-study-slot，而不是对话卡里", () => {
    const { container } = render(<ShellWithSidebar {...baseProps({ tabs: STUDY_TABS, children: thread() })} />);
    const slot = container.querySelector(".bear-study-slot");
    expect(slot).not.toBeNull();
    expect(slot?.querySelector(".bear-study")).not.toBeNull();
    expect(container.querySelector(".bear-thread-wrap .bear-study")).toBeNull();
  });

  it("专注模式下没有第三列，学习栏仍画在 thread 里", () => {
    const { container } = render(
      <ShellWithSidebar {...baseProps({ focusMode: true, children: thread() })} />,
    );
    expect(container.querySelector(".bear-study-slot")).toBeNull();
    expect(container.querySelector(".bear-thread-wrap.has-study .bear-study")).not.toBeNull();
  });
});

function CourseProbe(): ReactElement {
  const setDomains = useContext(DomainsSinkContext);
  const subject = useContext(CourseSubjectContext);
  useEffect(() => {
    setDomains?.({
      domains: [{ id: "ctm", title: "计算理论", courses: ["ctm"] }],
      open: () => undefined,
      bookSubjects: {},
    });
  }, [setDomains]);
  return <span className="course-probe">{subject?.title ?? ""}</span>;
}

const COURSE_TABS = {
  items: [
    { key: "control", label: "总控", active: false, busy: false },
    { key: "course:ctm", label: "CTM", active: true, busy: false },
  ],
  onPick: vi.fn(),
};

function LessonProbe(): ReactElement {
  const lesson = useContext(CourseLessonContext);
  return <span className="lesson-probe">{lesson ?? ""}</span>;
}

describe("ShellWithSidebar 课程科目", () => {
  it("课程会话里把这一科的科目交给开课卡", () => {
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({ tabs: COURSE_TABS, sessionTitle: "CTM", children: <CourseProbe /> })}
      />,
    );
    expect(container.querySelector(".course-probe")?.textContent).toBe("计算理论");
  });

  it("总控会话里没有科目", () => {
    const { container } = render(
      <ShellWithSidebar {...baseProps({ control: { mood: "idle" }, children: <CourseProbe /> })} />,
    );
    expect(container.querySelector(".course-probe")?.textContent).toBe("");
  });

  it("课程会话里把这个会话的课次交给「这节课」", () => {
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({ tabs: COURSE_TABS, sessionLesson: "D9", children: <LessonProbe /> })}
      />,
    );
    expect(container.querySelector(".lesson-probe")?.textContent).toBe("D9");
  });
});
