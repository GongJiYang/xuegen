// 接线：侧栏科目名字 → 页面 subject → Shell 的 planbook 换成 SubjectPage；
// 科目页右上角是「问这门课」（点了打开这一科的问答会话），别的页仍是「和总控聊」。
import { useContext, useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Folder } from "../../core/nav/folders.js";
import type * as foldersModule from "../../core/nav/folders.js";
import type { ShellProps } from "../contract.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { askStrings } from "../../core/domain/ask-strings.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { strings } from "../../core/strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import { DomainsSinkContext, type DomainsSink } from "./tiles-context.js";
import { AskIntro } from "./ask-intro.js";
import { ShellWithSidebar } from "./shell-with-sidebar.js";

const SUBJECT: Folder = {
  key: "subject:discrete-math",
  name: "离散数学",
  custom: false,
  rows: [],
  today: null,
  dot: "none",
};

vi.mock("../../core/nav/folders.js", async (importOriginal) => {
  const actual = await importOriginal<typeof foldersModule>();
  return { ...actual, buildFolders: () => [SUBJECT] };
});

vi.mock("./subject-page.js", () => ({
  SubjectPage: (props: { subjectId: string; startTab?: string }) => (
    <div className="fake-subject-page" data-id={props.subjectId} data-tab={props.startTab ?? ""} />
  ),
}));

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
    pendingSwitch: false,
    confirmSwitch: vi.fn(),
    cancelSwitch: vi.fn(),
    agentStatus: "ready",
    notices: [],
    onDismissNotice: vi.fn(),
    tools: [{ id: "progress", name: strings.tools.progress, shortcut: "1" }],
    activeTool: null,
    onOpenTool: vi.fn(),
    focusMode: false,
    onToggleFocus: vi.fn(),
    style: "plain",
    onSelectStyle: vi.fn(),
    styleCourse: null,
    onPrompt: vi.fn(),
    panels: SAMPLE_PANELS,
    planbook: <div className="fake-planbook" />,
    chatOpen: false,
    onToggleChat: vi.fn(),
    ...overrides,
  };
}

describe("ShellWithSidebar 科目页", () => {
  it("点侧栏科目名字打开科目页，把首个科目的 SubjectPage 放进 planbook", async () => {
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(container.querySelector<HTMLButtonElement>('[title="离散数学"]')!);
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("subject");
    expect(container.querySelector(".fake-subject-page")?.getAttribute("data-id")).toBe("discrete-math");
    expect(container.querySelector(".fake-planbook")).toBeNull();
  });

  it("科目页右上角是「问这门课」，点了打开这一科的问答会话", async () => {
    const open = vi.fn();
    const sink: DomainsSink = {
      domains: [{ id: "discrete-math", title: "离散数学" }],
      open,
      bookSubjects: {},
    };
    const { container } = render(
      <ShellWithSidebar {...props({ planbook: <SinkPlanbook sink={sink} /> })} />,
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>('[title="离散数学"]')!);
    const ask = screen.getByRole("button", { name: subjectStrings.askTop });
    expect(screen.queryByRole("button", { name: strings.planbook.chatShow })).toBeNull();
    await userEvent.click(ask);
    expect(open).toHaveBeenCalledWith("discrete-math");
  });

  it("计划本页右上角仍是「和总控聊」", async () => {
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(container.querySelector<HTMLButtonElement>('[title="计划本"]')!);
    expect(screen.getByRole("button", { name: strings.planbook.chatShow })).toBeTruthy();
    expect(screen.queryByRole("button", { name: subjectStrings.askTop })).toBeNull();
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
});
