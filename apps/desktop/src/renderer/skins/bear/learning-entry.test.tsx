import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ShellProps } from "../contract.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { strings } from "../../core/strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import { ShellWithSidebar } from "./shell-with-sidebar.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function props(overrides: Partial<ShellProps> = {}): ShellProps {
  return {
    children: null,
    tabs: {
      items: [{ key: "control", label: "总控", active: true, busy: false }],
      onPick: vi.fn(),
    },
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
    tools: [
      { id: "progress", name: strings.tools.progress, shortcut: "1" },
      { id: "skills", name: strings.tools.skills, shortcut: "5" },
    ],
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

describe("流程与设定入口", () => {
  it("点入口关掉设置弹框并切到流程与设定页", async () => {
    const { container, rerender } = render(<ShellWithSidebar {...props()} />);
    rerender(<ShellWithSidebar {...props({ activeTool: "skills" })} />);
    expect(screen.getByRole("dialog", { name: strings.tools.skills })).toBeTruthy();
    const row = document.querySelector(".bear-sk-learning");
    if (!(row instanceof HTMLElement)) throw new Error("no learning entry");
    expect(row.textContent).toContain("流程与设定");
    expect(row.textContent).toContain("都是默认");
    await userEvent.click(row.querySelector<HTMLButtonElement>("button")!);
    expect(screen.queryByRole("dialog", { name: strings.tools.skills })).toBeNull();
    expect(container.querySelector(".bear-learning")).not.toBeNull();
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("learning");
  });

  it("专注模式没有入口", async () => {
    const { rerender } = render(
      <ShellWithSidebar {...props({ focusMode: true, planbook: null })} />,
    );
    rerender(
      <ShellWithSidebar {...props({ focusMode: true, planbook: null, activeTool: "skills" })} />,
    );
    expect(document.querySelector(".bear-sk-learning")).toBeNull();
  });

  it("课程会话里点入口不切回总控，返回回到原会话", async () => {
    const onPick = vi.fn();
    const courseTabs = {
      items: [
        { key: "control", label: "总控", active: false, busy: false },
        { key: "course:ctm", label: "CTM", active: true, busy: false },
      ],
      onPick,
    };
    const { container, rerender } = render(
      <ShellWithSidebar {...props({ tabs: courseTabs, sessionTitle: "CTM" })} />,
    );
    rerender(
      <ShellWithSidebar {...props({ tabs: courseTabs, sessionTitle: "CTM", activeTool: "skills" })} />,
    );
    const row = document.querySelector(".bear-sk-learning");
    if (!(row instanceof HTMLElement)) throw new Error("no learning entry");
    await userEvent.click(row.querySelector<HTMLButtonElement>("button")!);
    expect(onPick).not.toHaveBeenCalled();
    expect(container.querySelector(".bear-learning")).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "返回对话" }));
    expect(onPick).not.toHaveBeenCalled();
    expect(container.querySelector(".bear-learning")).toBeNull();
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBeNull();
  });

  it("设置页上右侧学习栏隐藏，返回会话后恢复显示", async () => {
    const onPick = vi.fn();
    const courseTabs = {
      items: [
        { key: "control", label: "总控", active: false, busy: false },
        { key: "course:ctm", label: "CTM", active: true, busy: false },
      ],
      onPick,
    };
    const { container, rerender } = render(
      <ShellWithSidebar {...props({ tabs: courseTabs, sessionTitle: "CTM" })} />,
    );
    rerender(
      <ShellWithSidebar {...props({ tabs: courseTabs, sessionTitle: "CTM", activeTool: "skills" })} />,
    );
    const row = document.querySelector(".bear-sk-learning");
    if (!(row instanceof HTMLElement)) throw new Error("no learning entry");
    await userEvent.click(row.querySelector<HTMLButtonElement>("button")!);
    const slot = container.querySelector(".bear-study-slot");
    expect(slot).not.toBeNull();
    expect(slot?.hasAttribute("hidden")).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "返回对话" }));
    expect(container.querySelector(".bear-study-slot")?.hasAttribute("hidden")).toBe(false);
  });
});
