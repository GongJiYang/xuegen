/**
 * Bear Shell behaviour: the drawer and the 「⋯」 menu.
 *
 * `activeTool` opens the drawer on the matching tab, switching a tab reports
 * `onOpenTool`, focus mode leaves only 「⋯」 in the title bar, the context
 * popover shows the usage detail and runs `onCompact`, and each top-level menu
 * item calls its props callback.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Shell } from "./shell.js";
import type { ShellProps, ToolDescriptor } from "../contract.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { strings } from "../../core/strings.js";
import { checkStrings } from "../../core/check/strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { useLessonView } from "../../core/lesson-views/context.js";
import { lessonViewStrings } from "../../core/lesson-views/strings.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";

afterEach(cleanup);

// jsdom has no Web Animations API; the Animate UI dropdown's staggered rows
// call `element.animate` when the menu opens, so give it a cancellable stub.
if (typeof Element.prototype.animate !== "function") {
  Element.prototype.animate = vi.fn(() => ({
    cancel: vi.fn(),
    finish: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    finished: Promise.resolve(),
  })) as unknown as Element["animate"];
  Element.prototype.getAnimations = vi.fn(() => []) as unknown as Element["getAnimations"];
}

const TOOLS: ToolDescriptor[] = [
  { id: "progress", name: strings.tools.progress, shortcut: "1" },
  { id: "reading", name: strings.tools.reading, shortcut: "2" },
  { id: "cards", name: strings.tools.cards, shortcut: "3" },
  { id: "calendar", name: strings.tools.calendar, shortcut: "4" },
  { id: "skills", name: strings.tools.skills, shortcut: "5" },
];

function baseProps(overrides: Partial<ShellProps> = {}): ShellProps {
  return {
    children: null,
    tabs: null,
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

describe("Bear Shell", () => {
  const drawerTitle = (): string | null =>
    document.querySelector(".bear-drawer .bear-dlg-title")?.textContent ?? null;

  it("starts closed on the app's default tool, then opens the drawer on the requested tool", () => {
    const { rerender } = render(<Shell {...baseProps({ activeTool: "progress" })} />);
    expect(document.querySelector(".bear-drawer")).toBeNull();
    rerender(<Shell {...baseProps({ activeTool: "calendar" })} />);
    expect(document.querySelector(".bear-drawer")).not.toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(drawerTitle()).toBe(strings.tools.calendar);
    rerender(<Shell {...baseProps({ activeTool: "progress" })} />);
    expect(drawerTitle()).toBe(strings.tools.progress);
    // The progress panel's content is inside the drawer.
    expect(screen.getByRole("button", { name: strings.progress.newCourse })).toBeTruthy();
  });

  it("switches the drawer tool from a ⌘2 shortcut", () => {
    const onOpenTool = vi.fn();
    render(<Shell {...baseProps({ activeTool: "progress", onOpenTool })} />);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "2", metaKey: true, cancelable: true }));
    expect(onOpenTool).toHaveBeenCalledWith("reading");
  });

  it("opens the drawer from the 课程与计划 title-bar button without tabs", async () => {
    render(<Shell {...baseProps()} />);
    expect(document.querySelector(".bear-drawer")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: strings.topBar.coursesAndPlans }));
    expect(document.querySelector(".bear-drawer")).not.toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(drawerTitle()).toBe(strings.tools.progress);
  });

  it("keeps only the ⋯ menu in the title bar in focus mode", () => {
    render(<Shell {...baseProps({ focusMode: true, sessionTitle: "CTM 7 周" })} />);
    expect(screen.getByRole("button", { name: "⋯" })).toBeTruthy();
    expect(screen.queryByText("CTM 7 周")).toBeNull();
    expect(screen.queryByRole("button", { name: strings.topBar.coursesAndPlans })).toBeNull();
    expect(screen.queryByRole("button", { name: /上下文/ })).toBeNull();
  });

  it("shows the context detail in a popover and runs onCompact", async () => {
    const onCompact = vi.fn();
    const contextUsage = contextUsageView(
      { tokens: 52_000, contextWindow: 128_000, percent: 40.6 },
      false,
      onCompact,
    );
    render(<Shell {...baseProps({ contextUsage })} />);
    await userEvent.click(screen.getByRole("button", { name: contextUsage.label }));
    expect(await screen.findByText(contextUsage.detail)).toBeTruthy();
    const compact = screen.getByRole("button", { name: strings.chat.compactNow });
    expect(compact.classList.contains("bear-link")).toBe(true);
    await userEvent.click(compact);
    expect(onCompact).toHaveBeenCalledTimes(1);
  });

  it("runs the top-level ⋯ menu callbacks", async () => {
    const onNewSession = vi.fn();
    const onOpenSessions = vi.fn();
    const onToggleFocus = vi.fn();
    render(<Shell {...baseProps({ onNewSession, onOpenSessions, onToggleFocus })} />);

    await userEvent.click(screen.getByRole("button", { name: "⋯" }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: new RegExp(strings.topBar.newSession) }),
    );
    expect(onNewSession).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "⋯" }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: new RegExp(strings.topBar.sessionList) }),
    );
    expect(onOpenSessions).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "⋯" }));
    await userEvent.click(
      await screen.findByRole("menuitemcheckbox", { name: new RegExp(strings.topBar.focusMode) }),
    );
    expect(onToggleFocus).toHaveBeenCalledTimes(1);
  });

  it("renders a session title and falls back to 自由提问", () => {
    render(<Shell {...baseProps({ sessionTitle: "CTM 7 周" })} />);
    expect(screen.getByText("CTM 7 周")).toBeTruthy();
    cleanup();
    render(<Shell {...baseProps({ sessionTitle: null })} />);
    expect(screen.getByText(strings.chat.freeSession)).toBeTruthy();
  });
});

describe("Bear Shell control-session dialog (批 6b-2)", () => {
  // A change of `activeTool` is what opens the dialog: the startup tool counts
  // as dismissed, so mount on another tool first and then rerender.
  const plan = <div className="bear-pb-stub" />;

  it("opens the 书房 dialog on activeTool === reading, titled 书房 with the caption", () => {
    const { rerender } = render(<Shell {...baseProps({ planbook: plan, activeTool: "progress" })} />);
    rerender(<Shell {...baseProps({ planbook: plan, activeTool: "reading" })} />);
    const dialog = screen.getByRole("dialog", { name: strings.panel.blockShelf });
    expect(dialog.classList.contains("bear-dlg")).toBe(true);
    expect(dialog.getAttribute("data-tool")).toBe("reading");
    const top = dialog.querySelector(".bear-dlg-top");
    if (top === null) throw new Error("dialog has no top row");
    const cap = top.querySelector(".bear-dlg-cap");
    expect(cap?.textContent).toBe(strings.panel.shelfDialogCaption);
    expect(strings.panel.shelfDialogCaption).toBe("自己读每天一段（≤ 20 页）；按星期读的书一次一节；代读只写要点、不算页数");
    // The dialog holds the 阅读 panel itself (ReadingPanel's root is .bear-read).
    expect(dialog.querySelector(".bear-read")).not.toBeNull();
    // The caption sits after the title and before the close button.
    expect(top.firstElementChild?.className).toBe("bear-dlg-title");
    expect(top.lastElementChild?.className).toBe("bear-drawer-close");
  });

  it("keeps the 技能 dialog untitled-by-caption and tagged with its tool", () => {
    const { rerender } = render(<Shell {...baseProps({ planbook: plan, activeTool: "reading" })} />);
    rerender(<Shell {...baseProps({ planbook: plan, activeTool: "skills" })} />);
    const dialog = screen.getByRole("dialog", { name: strings.tools.skills });
    expect(dialog.getAttribute("data-tool")).toBe("skills");
    expect(dialog.querySelector(".bear-dlg-cap")).toBeNull();
  });

  it("closes the 技能 dialog after 交给总控 (P3)", async () => {
    const onAsk = vi.fn();
    const panels: ShellProps["panels"] = {
      ...SAMPLE_PANELS,
      skills: {
        ...SAMPLE_PANELS.skills,
        check: {
          last: "上次 11-17 10:20",
          button: "重新检查",
          running: false,
          status: null,
          groups: [{ title: "库", hint: "断链", count: 1, lines: ["有空目录"] }],
          hasProblems: true,
          onRun: vi.fn(),
          onAsk,
        },
      },
    };
    const { rerender } = render(<Shell {...baseProps({ planbook: plan, activeTool: "reading", panels })} />);
    rerender(<Shell {...baseProps({ planbook: plan, activeTool: "skills", panels })} />);
    await userEvent.click(screen.getByRole("button", { name: checkStrings.ask }));
    expect(onAsk).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: strings.tools.skills })).toBeNull();
  });

  it("reopens the 书房 dialog when the same tool is asked for again (批 6 返修)", async () => {
    const { rerender } = render(<Shell {...baseProps({ planbook: plan, activeTool: "progress" })} />);
    rerender(<Shell {...baseProps({ planbook: plan, activeTool: "reading", toolRequest: 1 })} />);
    expect(document.querySelector(".bear-dlg")).not.toBeNull();

    const close = screen
      .getByRole("dialog", { name: strings.panel.blockShelf })
      .querySelector(".bear-drawer-close");
    if (close === null) throw new Error("dialog has no close button");
    await userEvent.click(close);
    expect(document.querySelector(".bear-dlg")).toBeNull();

    // A second click on 打开书房 → asks for the same tool again; the request
    // number is what makes it a fresh request.
    rerender(<Shell {...baseProps({ planbook: plan, activeTool: "reading", toolRequest: 2 })} />);
    expect(document.querySelector(".bear-dlg")).not.toBeNull();
  });

  it("does not reopen a dismissed dialog on a rerender with the same request", () => {
    const { rerender } = render(<Shell {...baseProps({ planbook: plan, activeTool: "progress" })} />);
    rerender(<Shell {...baseProps({ planbook: plan, activeTool: "reading", toolRequest: 1 })} />);
    const close = screen
      .getByRole("dialog", { name: strings.panel.blockShelf })
      .querySelector(".bear-drawer-close");
    if (close === null) throw new Error("dialog has no close button");
    return userEvent.click(close).then(() => {
      expect(document.querySelector(".bear-dlg")).toBeNull();
      // Same tool, same request: an unrelated rerender must not reopen it.
      rerender(<Shell {...baseProps({ planbook: plan, activeTool: "reading", toolRequest: 1 })} />);
      expect(document.querySelector(".bear-dlg")).toBeNull();
    });
  });

  it("still uses the drawer (not the dialog) outside the control session", () => {
    const { rerender } = render(<Shell {...baseProps({ planbook: null, activeTool: "progress" })} />);
    rerender(<Shell {...baseProps({ planbook: null, activeTool: "reading" })} />);
    expect(document.querySelector(".bear-dlg")).toBeNull();
    expect(document.querySelector(".bear-drawer")).not.toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });
});

describe("课程会话里技能与设置一律弹框、抽屉无页签 (12-05)", () => {
  it("课程会话点技能与设置用弹框，不是抽屉", () => {
    const { rerender } = render(<Shell {...baseProps({ planbook: null, activeTool: "progress" })} />);
    rerender(<Shell {...baseProps({ planbook: null, activeTool: "skills" })} />);
    expect(document.querySelector(".bear-dlg")).not.toBeNull();
    expect(document.querySelector(".bear-drawer")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("课程会话打开总进度仍用抽屉，标题是总进度且无页签", () => {
    const { rerender } = render(<Shell {...baseProps({ planbook: null, activeTool: null })} />);
    rerender(<Shell {...baseProps({ planbook: null, activeTool: "progress" })} />);
    expect(document.querySelector(".bear-drawer")).not.toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(document.querySelector(".bear-drawer .bear-dlg-title")?.textContent).toBe(
      strings.tools.progress,
    );
  });

  it("总控会话打开技能与设置仍是弹框", () => {
    const plan = <div className="bear-pb-stub" />;
    const { rerender } = render(<Shell {...baseProps({ planbook: plan, activeTool: "reading" })} />);
    rerender(<Shell {...baseProps({ planbook: plan, activeTool: "skills" })} />);
    const dialog = screen.getByRole("dialog", { name: strings.tools.skills });
    expect(dialog.classList.contains("bear-dlg")).toBe(true);
    expect(document.querySelector(".bear-drawer")).toBeNull();
  });
});

describe("Bear Shell session shortcuts", () => {
  const tabs = (onPick = vi.fn()): ShellProps["tabs"] => ({
    items: [
      { key: "control", label: "总控 · C1", active: false, busy: false },
      { key: "course:epp", label: "离散 D4", active: true, busy: true },
      { key: "course:ctm", label: "CTM D1", active: false, busy: false },
    ],
    onPick,
  });

  it("不再画旧标签条：标题照常显示，标签按钮都没了", () => {
    render(<Shell {...baseProps({ tabs: tabs(), sessionTitle: "CTM 7 周" })} />);
    expect(screen.getByText("CTM 7 周")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "总控 · C1" })).toBeNull();
    expect(screen.queryByRole("button", { name: /离散 D4/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "＋" })).toBeNull();
  });

  it("⌃Tab / ⌃⇧Tab 切换会话", () => {
    const onPick = vi.fn();
    render(<Shell {...baseProps({ tabs: tabs(onPick) })} />);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", ctrlKey: true }));
    expect(onPick).toHaveBeenLastCalledWith("course:ctm");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", ctrlKey: true, shiftKey: true }));
    expect(onPick).toHaveBeenLastCalledWith("control");
  });

  it("⌘0 jumps to 总控 and is marked handled so the body-scale reset skips it", () => {
    const onPick = vi.fn();
    render(<Shell {...baseProps({ tabs: tabs(onPick) })} />);
    const event = new KeyboardEvent("keydown", { key: "0", metaKey: true, cancelable: true });
    window.dispatchEvent(event);
    expect(onPick).toHaveBeenLastCalledWith("control");
    expect(event.defaultPrevented).toBe(true);
  });
});

describe("Bear Shell · 上课视图偏好", () => {
  it("provides skin lesson view prefs and writes changes back through onSkinOption", async () => {
    const onSkinOption = vi.fn();
    function Probe() {
      const lessonView = useLessonView();
      return (
        <>
          <span data-testid="view">{lessonView.prefs.view}</span>
          <button type="button" onClick={() => lessonView.setView("chat")}>
            {lessonViewStrings.views.chat.name}
          </button>
        </>
      );
    }
    render(
      <Shell
        {...baseProps({
          skinOptions: { lessonView: "canvas", lessonLayout: "scroll" },
          onSkinOption,
          children: <Probe />,
        })}
      />,
    );
    expect(screen.getByTestId("view").textContent).toBe("canvas");
    await userEvent.click(screen.getByRole("button", { name: lessonViewStrings.views.chat.name }));
    expect(onSkinOption).toHaveBeenCalledWith("lessonView", "chat");
  });
});
