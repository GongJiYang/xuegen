// 接线：侧栏科目名字 → 页面 subject → Shell 的 planbook 换成 SubjectPage。
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Folder } from "../../core/nav/folders.js";
import type * as foldersModule from "../../core/nav/folders.js";
import type { ShellProps } from "../contract.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { strings } from "../../core/strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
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
  SubjectPage: (props: { subjectId: string }) => (
    <div className="fake-subject-page" data-id={props.subjectId} />
  ),
}));

afterEach(cleanup);

const tabs = { items: [{ key: "control", label: "总控", active: true, busy: false }], onPick: vi.fn() };

function props(): ShellProps {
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
});
