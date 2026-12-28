import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { XuegenBridge } from "@shared/protocol.js";
import type { ShellProps, ToolDescriptor } from "../contract.js";
import type { ChatState } from "../../core/chat/chat-reducer.js";
import { initialChatState } from "../../core/chat/chat-reducer.js";
import { isComposerDisabled, noticesFor } from "../../core/chat/view-models.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { strings } from "../../core/strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { Shell } from "./shell.js";
import { Thread } from "./slots.js";
import { Composer } from "./composer.js";
import { ComposerModelContext } from "./composer-model.js";
import { ShellNavContext } from "./tiles-context.js";
import type { KeysTarget } from "./use-keys-focus.js";

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, "xuegen");
});

function stubData(data: ReturnType<typeof vi.fn>): void {
  window.xuegen = { data } as unknown as XuegenBridge;
}

const MODEL = { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek V4" };

const TOOLS: ToolDescriptor[] = [
  { id: "progress", name: strings.tools.progress, shortcut: "1" },
  { id: "reading", name: strings.tools.reading, shortcut: "2" },
  { id: "cards", name: strings.tools.cards, shortcut: "3" },
  { id: "calendar", name: strings.tools.calendar, shortcut: "4" },
  { id: "skills", name: strings.tools.skills, shortcut: "5" },
];

function chatState(over: Partial<ChatState> = {}): ChatState {
  return {
    ...initialChatState,
    agentStatus: "ready",
    models: [MODEL],
    session: {
      cwd: "/x",
      model: MODEL,
      sessionFile: null,
      sessionId: null,
      streaming: false,
      queuedFollowUps: 0,
      thinkingLevel: null,
      thinkingLevels: [],
      role: { kind: "free" },
    },
    ...over,
  };
}

function shellProps(over: Partial<ShellProps> = {}): ShellProps {
  return {
    children: null,
    tabs: null,
    sessionTitle: null,
    control: null,
    contextUsage: contextUsageView(null, false, vi.fn()),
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
    models: [MODEL],
    currentModel: MODEL,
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
    ...over,
  };
}

interface BearWindowProps {
  state: ChatState;
  notices?: ShellProps["notices"];
  onDismissNotice?: (index: number) => void;
  onSend?: (text: string) => void;
  openKeys?: (target?: KeysTarget) => void;
  requestMenu?: () => void;
}

function BearWindow({
  state,
  notices,
  onDismissNotice = vi.fn(),
  onSend = vi.fn(),
  openKeys = vi.fn(),
  requestMenu = vi.fn(),
}: BearWindowProps) {
  const model = state.session?.model ?? null;
  return (
    <ShellNavContext.Provider value={{ openSubject: vi.fn(), openChat: vi.fn(), openKeys }}>
      <ComposerModelContext.Provider
        value={{
          models: state.models,
          current: model,
          onSelect: vi.fn(),
          menuRequest: 0,
          requestMenu,
        }}
      >
        <Shell
          {...shellProps({
            notices: notices ?? noticesFor(state),
            onDismissNotice,
            models: state.models,
            currentModel: model,
            agentStatus: state.agentStatus,
            children: (
              <>
                <Thread
                  termReader={null}
                  header={null}
                  older={null}
                  messages={state.messages}
                  thinking={false}
                  noModels={state.models.length === 0}
                  modelsReason={state.modelsReason}
                  intro={null}
                  systemNotes={[]}
                  activity={null}
                  pin={null}
                  book={null}
                  renderMessage={() => null}
                />
                <Composer
                  streaming={false}
                  disabled={isComposerDisabled(state)}
                  onSend={onSend}
                  onStop={() => null}
                  onRetract={() => null}
                  restoreDraft={null}
                  onRestoreDraftTaken={vi.fn()}
                  commandsOpen={false}
                  commandGroups={[]}
                  commands={[]}
                  selectedCommand={0}
                  onSelectCommand={vi.fn()}
                  onRunCommand={vi.fn()}
                  onCloseCommands={vi.fn()}
                  onInput={vi.fn()}
                  focusRequest={0}
                  lessonActions={[]}
                />
              </>
            ),
          })}
        />
      </ComposerModelContext.Provider>
    </ShellNavContext.Provider>
  );
}

describe("Bear 窗口里问不了时的提示", () => {
  it("没有模型时全窗口只说一次，顶部没有提示条，也不出现终端、login、unknown", () => {
    const state = chatState({
      models: [],
      modelsReason: "No models available. Configure a provider to continue.",
      session: {
        cwd: "/x",
        model: null,
        sessionFile: null,
        sessionId: null,
        streaming: false,
        queuedFollowUps: 0,
        thinkingLevel: null,
        thinkingLevels: [],
        role: { kind: "free" },
      },
    });
    const { container } = render(<BearWindow state={state} />);
    expect(screen.getAllByText("还没有能用的模型")).toHaveLength(1);
    expect(container.querySelector(".bear-notices")).toBeNull();
    const text = document.body.textContent ?? "";
    expect(text).not.toContain("终端");
    expect(text).not.toContain("login");
    expect(text).not.toContain("unknown");
    const trouble = container.querySelector(".bear-composer-trouble");
    expect(trouble?.classList.contains("bear-card")).toBe(true);
    expect(trouble?.classList.contains("bear-card--sm")).toBe(true);
    expect(trouble?.querySelector('[role="alert"]')?.textContent).toContain("还没有能用的模型");
    const card = container.querySelector(".bear-ccard");
    if (card === null || trouble === null) throw new Error("missing composer card");
    expect(trouble.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("单个请求出错显示这次没做成、能关，输入框还能发", async () => {
    const onSend = vi.fn();
    const onDismissNotice = vi.fn();
    const state = chatState({ errors: ["请求格式不对"] });
    const { container } = render(
      <BearWindow state={state} onSend={onSend} onDismissNotice={onDismissNotice} />,
    );
    const inline = container.querySelector(".bear-composer-trouble");
    if (inline === null) throw new Error("missing composer trouble");
    expect(within(inline as HTMLElement).getByRole("alert").textContent).toContain("请求格式不对");
    expect(isComposerDisabled(state)).toBe(false);
    await userEvent.click(within(inline as HTMLElement).getByRole("button", { name: strings.chat.dismiss }));
    expect(onDismissNotice).toHaveBeenCalledWith(0);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    await userEvent.type(field, "还能发{Enter}");
    expect(onSend).toHaveBeenCalledWith("还能发");
  });

  it("关掉输入框上方那条只关这一条，关顶部那条也只关那一条", async () => {
    const state = chatState({ errors: ["已有 4 个会话在回答，等一个答完再发。"] });
    const onDismissNotice = vi.fn();
    const freshness = {
      tone: "info" as const,
      text: "这是 11-16 的「CTM」会话。",
      action: { label: "开今天的课 →", run: vi.fn() },
    };
    const { container } = render(
      <BearWindow
        state={state}
        notices={[freshness, ...noticesFor(state)]}
        onDismissNotice={onDismissNotice}
      />,
    );
    const top = container.querySelector(".bear-notices");
    const inline = container.querySelector(".bear-composer-trouble");
    if (top === null || inline === null) throw new Error("missing notices");
    await userEvent.click(within(inline as HTMLElement).getByRole("button", { name: strings.chat.dismiss }));
    expect(onDismissNotice).toHaveBeenLastCalledWith(1);
    await userEvent.click(within(top as HTMLElement).getByRole("button", { name: strings.chat.dismiss }));
    expect(onDismissNotice).toHaveBeenLastCalledWith(0);
  });

  it("点去填密钥打开密钥设置，点换个模型打开模型菜单", async () => {
    const openKeys = vi.fn();
    const requestMenu = vi.fn();
    const noModels = chatState({
      models: [],
      modelsReason: "No models available.",
      session: null,
    });
    const first = render(<BearWindow state={noModels} openKeys={openKeys} />);
    await userEvent.click(screen.getByRole("button", { name: "去填密钥" }));
    expect(openKeys).toHaveBeenCalledTimes(1);
    expect(openKeys).toHaveBeenCalledWith({ kind: "models" });
    first.unmount();
    render(<BearWindow state={chatState({ swapped: true })} requestMenu={requestMenu} />);
    await userEvent.click(screen.getByRole("button", { name: "换个模型" }));
    expect(requestMenu).toHaveBeenCalledTimes(1);
  });

  it("换成另一条提示时详情回到收起", async () => {
    const first = chatState({ errors: ["429 Too Many Requests"] });
    const { rerender, container } = render(<BearWindow state={first} />);
    const detail = screen.getByRole("button", { name: strings.chat.errorDetail });
    await userEvent.click(detail);
    expect(detail.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".bear-trouble-detail pre")?.textContent).toBe("429 Too Many Requests");
    rerender(<BearWindow state={chatState({ errors: ["boom"] })} />);
    const next = screen.getByRole("button", { name: strings.chat.errorDetail });
    expect(next.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".bear-trouble-detail")).toBeNull();
  });

  it("没有模型或重启中时能打字但发不出去，好了以后同一段字能发", async () => {
    const onSend = vi.fn();
    const noModels = chatState({
      models: [],
      modelsReason: "No models available.",
      session: null,
    });
    const { rerender } = render(<BearWindow state={noModels} onSend={onSend} />);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    await userEvent.type(field, "留着的话{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(field.value).toBe("留着的话");
    rerender(<BearWindow state={chatState()} onSend={onSend} />);
    await userEvent.type(field, "{Enter}");
    expect(onSend).toHaveBeenCalledWith("留着的话");
    cleanup();
    const restarting = chatState({ agentStatus: "restarting" });
    const second = render(<BearWindow state={restarting} onSend={onSend} />);
    const again = screen.getByRole("textbox") as HTMLTextAreaElement;
    await userEvent.type(again, "重启时写的{Enter}");
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(again.value).toBe("重启时写的");
    second.rerender(<BearWindow state={chatState()} onSend={onSend} />);
    await userEvent.type(again, "{Enter}");
    expect(onSend).toHaveBeenLastCalledWith("重启时写的");
  });

  it("两种停了都有重新启动主按钮，详情还在", () => {
    for (const fatal of [
      { error: "agent 进程反复退出，已停止自动重启。", gaveUp: true },
      { error: "未找到 agent 进程入口：/x", gaveUp: false },
    ]) {
      const { unmount } = render(<BearWindow state={chatState({ fatal, agentStatus: "crashed" })} />);
      const restart = screen.getByRole("button", { name: "重新启动" });
      expect(restart.className).toContain("bear-btn-primary");
      expect(screen.getByRole("button", { name: strings.chat.errorDetail })).toBeTruthy();
      unmount();
    }
    const stopped = render(<BearWindow state={chatState({ agentStatus: "stopped" })} />);
    expect(screen.getByRole("button", { name: "重新启动" }).className).toContain("bear-btn-primary");
    stopped.unmount();
  });

  it("没有模型、重启中、启动中都没有重新启动", () => {
    const cases = [
      chatState({ models: [], modelsReason: "No models available.", session: null }),
      chatState({ agentStatus: "restarting" }),
      chatState({ agentStatus: "starting" }),
    ];
    for (const state of cases) {
      const { unmount } = render(<BearWindow state={state} />);
      expect(screen.queryByRole("button", { name: "重新启动" })).toBeNull();
      unmount();
    }
  });

  it("连点两次只发一次 agent.restart，等回应时禁用，失败后恢复能点", async () => {
    let resolve!: (value: unknown) => void;
    const pending = new Promise((next) => {
      resolve = next;
    });
    const data = vi.fn(() => pending);
    stubData(data);
    render(<BearWindow state={chatState({ fatal: { error: "boom", gaveUp: false } })} />);
    const button = screen.getByRole("button", { name: "重新启动" }) as HTMLButtonElement;
    await userEvent.click(button);
    expect(data).toHaveBeenCalledTimes(1);
    expect(data).toHaveBeenCalledWith({ kind: "agent.restart" });
    expect(button.disabled).toBe(true);
    await userEvent.click(button);
    expect(data).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve({ ok: false, code: "unknown", error: "失败" });
    });
    await waitFor(() => expect(button.disabled).toBe(false));
    await userEvent.click(button);
    expect(data).toHaveBeenCalledTimes(2);
  });

  it("已经打了字，走完停了 → 启动 → 好了，字还在，发得出去", async () => {
    const onSend = vi.fn();
    const stopped = chatState({ fatal: { error: "boom", gaveUp: false }, agentStatus: "crashed" });
    const { rerender } = render(<BearWindow state={stopped} onSend={onSend} />);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    await userEvent.type(field, "留着的话{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(field.value).toBe("留着的话");
    rerender(<BearWindow state={chatState({ agentStatus: "starting" })} onSend={onSend} />);
    expect(field.value).toBe("留着的话");
    rerender(<BearWindow state={chatState()} onSend={onSend} />);
    expect(field.value).toBe("留着的话");
    await userEvent.type(field, "{Enter}");
    expect(onSend).toHaveBeenCalledWith("留着的话");
  });
});
