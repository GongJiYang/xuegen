// ShellWithSidebar：普通模式多一条侧栏并把标签移进去，专注模式照旧。
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ShellWithSidebar } from "./shell-with-sidebar.js";
import type { ShellProps, ToolDescriptor } from "../contract.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { strings } from "../../core/strings.js";
import { navStrings } from "../../core/nav/strings.js";
import { SAMPLE_PANELS } from "../../gallery/panel-samples.js";
import { SAMPLE_MODELS } from "../../gallery/samples.js";

afterEach(cleanup);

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
    pendingSwitch: false,
    confirmSwitch: vi.fn(),
    cancelSwitch: vi.fn(),
    agentStatus: "ready",
    notices: [],
    onDismissNotice: vi.fn(),
    tools: TOOLS,
    activeTool: null,
    onOpenTool: vi.fn(),
    focusMode: false,
    onToggleFocus: vi.fn(),
    style: "plain",
    onSelectStyle: vi.fn(),
    styleCourse: null,
    onPrompt: vi.fn(),
    panels: SAMPLE_PANELS,
    planbook: null,
    chatOpen: false,
    onToggleChat: vi.fn(),
    ...overrides,
  };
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
