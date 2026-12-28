import { useCallback, useMemo, useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { AnswerStatus } from "./answer-status.js";
import { CanvasComposerNote } from "./composer-note.js";
import { CanvasFailurePublisher } from "./composer-failure.js";
import { Composer } from "./composer.js";
import { ComposerModelContext, type ComposerModel } from "./composer-model.js";
import { ComposerNoticeContext, type ComposerNotice } from "./bear-notices.js";
import { Thread } from "./slots.js";
import type { ComposerProps } from "../contract.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { troubleStrings } from "../../core/chat/trouble-strings.js";
import { composerStrings } from "../../core/chat/composer-strings.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import { truncateQuestion } from "../../core/lesson-article/failure-notice.js";
import type { ArticleLayout } from "../../core/lesson-article/layout.js";
import { strings } from "../../core/strings.js";
import { LessonViewContext, type LessonViewControl } from "../../core/lesson-views/context.js";
import { readLessonViewPrefs } from "../../core/lesson-views/registry.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";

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

function props(over: Partial<ComposerProps> = {}): ComposerProps {
  return {
    streaming: false,
    disabled: false,
    onSend: vi.fn(),
    onRetry: vi.fn(),
    onStop: vi.fn(() => null),
    onRetract: vi.fn(() => null),
    restoreDraft: null,
    onRestoreDraftTaken: vi.fn(),
    commandsOpen: false,
    commandGroups: [],
    commands: [],
    selectedCommand: 0,
    onSelectCommand: vi.fn(),
    onRunCommand: vi.fn(),
    onCloseCommands: vi.fn(),
    onInput: vi.fn(),
    focusRequest: 0,
    lessonActions: [],
    ...over,
  };
}

function cardMessage(): ChatMessage {
  const view: LessonCardView = { n: 1, title: "第 1 张", covers: [], paragraphs: ["正文"], terms: [] };
  const call: ToolCallView = { toolCallId: "t1", toolName: "lesson_card", argsSummary: "", status: "success", card: view };
  return { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: [call] };
}

function user(markdown: string, id = "u1"): ChatMessage {
  return { id, role: "user", markdown, streaming: false, toolCalls: [] };
}

function failed(errorMessage: string, over: Partial<ChatMessage> = {}): ChatMessage {
  return { id: "a9", role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage, ...over };
}

function layoutOf(failure: ChatMessage | null): ArticleLayout {
  return { opening: [], notes: [], failure, ending: null };
}

function baseModel(over: Partial<ComposerModel> = {}): ComposerModel {
  return {
    models: SAMPLE_MODELS,
    current: SAMPLE_MODELS[0] ?? null,
    onSelect: vi.fn(),
    menuRequest: 0,
    requestMenu: vi.fn(),
    handledMenuRequest: 0,
    onMenuRequestHandled: vi.fn(),
    ...over,
  };
}

function Scene({
  layout,
  messages,
  composerProps = {},
  model,
  notice = null,
  note = true,
}: {
  layout: ArticleLayout;
  messages: ChatMessage[];
  composerProps?: Partial<ComposerProps>;
  model?: ComposerModel | undefined;
  notice?: ComposerNotice | null;
  note?: boolean;
}) {
  return (
    <div className="bear-column">
      <div className="bear-canvas" />
      {note && <CanvasComposerNote streaming={false} waiting={false} cardN={1} endCard={false} />}
      <CanvasFailurePublisher messages={messages} layout={layout} />
      <ComposerNoticeContext.Provider value={notice}>
        <ComposerModelContext.Provider value={model ?? baseModel()}>
          <Composer {...props(composerProps)} />
        </ComposerModelContext.Provider>
      </ComposerNoticeContext.Provider>
    </div>
  );
}

function MenuScene({
  layout,
  messages,
  onRetry,
}: {
  layout: ArticleLayout;
  messages: ChatMessage[];
  onRetry: () => void;
}) {
  const [menuRequest, setMenuRequest] = useState(0);
  const [handledMenuRequest, setHandledMenuRequest] = useState(0);
  const requestMenu = useCallback(() => setMenuRequest((count) => count + 1), []);
  const onMenuRequestHandled = useCallback((request: number) => {
    setHandledMenuRequest((previous) => (request > previous ? request : previous));
  }, []);
  const model = useMemo<ComposerModel>(
    () => baseModel({ menuRequest, requestMenu, handledMenuRequest, onMenuRequestHandled }),
    [menuRequest, requestMenu, handledMenuRequest, onMenuRequestHandled],
  );
  return <Scene layout={layout} messages={messages} composerProps={{ onRetry }} model={model} />;
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("上课画布出错提示", () => {
  it("讲下一张失败只写「下一张没写出来」", async () => {
    const failure = failed("boom");
    render(<Scene layout={layoutOf(failure)} messages={[cardMessage(), user("下一张"), failure]} />);
    expect(await screen.findByText(articleStrings.nextFailed)).toBeTruthy();
  });

  it("其他代发动作失败只写摘要", async () => {
    const failure = failed("fetch failed");
    render(
      <Scene
        layout={layoutOf(failure)}
        messages={[cardMessage(), user(withActionMarker("收课", "close")), failure]}
      />,
    );
    expect(await screen.findByText("和模型的连接断了")).toBeTruthy();
  });

  it("Connection error. 写成和来源的连接断了", async () => {
    const failure = failed("Connection error.", { provider: "deepseek" });
    render(
      <Scene
        layout={layoutOf(failure)}
        messages={[cardMessage(), user(withActionMarker("收课", "close")), failure]}
      />,
    );
    expect(await screen.findByText("和「DeepSeek 官方」的连接断了")).toBeTruthy();
  });

  it("手动停止内容和原来一样，放在同一个位置", async () => {
    const failure = failed("Request was aborted");
    render(<Scene layout={layoutOf(failure)} messages={[cardMessage(), user("为什么？"), failure]} />);
    expect(await screen.findByText("已停止")).toBeTruthy();
    expect(screen.getByRole("button", { name: strings.chat.answerAgain })).toBeTruthy();
    expect(screen.getByRole("button", { name: strings.chat.answerAgain }).closest(".bear-canvas-notice")).not.toBeNull();
  });

  it("25 个字以上的提问截断显示，title 是全文", async () => {
    const question = "这是一个非常非常长的问题，长到超过二十四个字一定会被截断的对吧";
    const failure = failed("boom");
    render(<Scene layout={layoutOf(failure)} messages={[cardMessage(), user(question), failure]} />);
    const shown = truncateQuestion(question);
    expect(await screen.findByTitle(question)).toBeTruthy();
    expect(screen.getByText(`「${shown}」没答出来`)).toBeTruthy();
  });

  it("没有模型又有失败的提问时只显示「还没有能用的模型」", async () => {
    const failure = failed("boom");
    const inline: ComposerNotice = {
      notice: {
        tone: "error",
        text: troubleStrings.noModels,
        aboveInput: true,
        buttons: [{ kind: "keys", label: troubleStrings.fillKeys, primary: true }],
      },
      index: 0,
      onDismissNotice: vi.fn(),
    };
    render(
      <Scene
        layout={layoutOf(failure)}
        messages={[cardMessage(), user("为什么？"), failure]}
        notice={inline}
      />,
    );
    expect(await screen.findAllByText(troubleStrings.noModels)).toHaveLength(1);
    expect(screen.queryByText(/没答出来/)).toBeNull();
    expect(document.querySelectorAll(".bear-canvas-notice")).toHaveLength(1);
  });

  it("输入框收着、展开、查看模式三种都看得见提示，点重试调一次", async () => {
    const failure = failed("boom");
    const onRetry = vi.fn();
    const folded = render(
      <Scene
        layout={layoutOf(failure)}
        messages={[cardMessage(), user("为什么？"), failure]}
        composerProps={{ onRetry }}
      />,
    );
    expect(await screen.findByText(`「为什么？」没答出来`)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: strings.chat.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: composerStrings.ask }));
    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(screen.getByText(`「为什么？」没答出来`)).toBeTruthy();
    folded.unmount();

    window.localStorage.setItem("xuegen.canvas.viewMode.lesson", "1");
    render(<Scene layout={layoutOf(failure)} messages={[cardMessage(), user("为什么？"), failure]} />);
    expect(await screen.findByText(`「为什么？」没答出来`)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("收着时点换个模型先展开输入框再打开菜单，关掉后再收起展开不自己弹", async () => {
    const failure = failed("402 Insufficient Balance");
    render(
      <MenuScene
        layout={layoutOf(failure)}
        messages={[cardMessage(), user("为什么？"), failure]}
        onRetry={vi.fn()}
      />,
    );
    await screen.findByText(`「为什么？」没答出来：这个来源的余额不够了`);
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: strings.chat.changeModel }));
    expect(screen.getByRole("textbox")).toBeTruthy();
    const menu = await screen.findByRole("menu");
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    fireEvent.keyDown(window, { key: "j", metaKey: true });
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.keyDown(window, { key: "j", metaKey: true });
    expect(screen.getByRole("textbox")).toBeTruthy();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("重试成功后提示消失", async () => {
    const failure = failed("boom");
    const messages = [cardMessage(), user("为什么？"), failure];
    const { rerender } = render(<Scene layout={layoutOf(failure)} messages={messages} />);
    expect(await screen.findByText(`「为什么？」没答出来`)).toBeTruthy();
    rerender(<Scene layout={layoutOf(null)} messages={[cardMessage()]} />);
    await waitFor(() => expect(screen.queryByText(`「为什么？」没答出来`)).toBeNull());
  });
});

describe("没有画布的会话样子不变", () => {
  function renderTalk(messages: ChatMessage[], lessonView?: "chat") {
    const thread = (
      <Thread
        termReader={null}
        header={null}
        older={null}
        messages={messages}
        thinking={false}
        noModels={false}
        modelsReason={null}
        intro={null}
        systemNotes={[]}
        activity={null}
        pin={null}
        renderMessage={(message) =>
          message.errorMessage ? (
            <AnswerStatus raw={message.errorMessage} hasText onRetry={vi.fn()} />
          ) : (
            <p>{message.markdown}</p>
          )
        }
      />
    );
    const control: LessonViewControl | null =
      lessonView === undefined
        ? null
        : {
            prefs: readLessonViewPrefs({ lessonView }),
            setView: vi.fn(),
            setLayout: vi.fn(),
            setEnabled: vi.fn(),
          };
    return render(
      <div className="bear-column">
        {control === null ? thread : <LessonViewContext.Provider value={control}>{thread}</LessonViewContext.Provider>}
        <ComposerModelContext.Provider value={baseModel()}>
          <Composer {...props()} />
        </ComposerModelContext.Provider>
      </div>,
    );
  }

  it("自由提问和课程会话（没有画布）仍在回答末尾说出错，输入框上方不再多一条", async () => {
    const failure = failed("boom");
    const free = renderTalk([user("为什么？"), failure]);
    expect(free.container.querySelector(".bear-turn-part .bear-answer-status")?.textContent).toContain("这次没答出来");
    expect(free.container.querySelector(".bear-canvas-notice")).toBeNull();
    expect(free.container.querySelector(".bear-composer-trouble")).toBeNull();
    free.unmount();

    const course = renderTalk([cardMessage(), user("为什么？"), failure], "chat");
    expect(course.container.querySelector(".bear-turn-part .bear-answer-status")?.textContent).toContain("这次没答出来");
    expect(course.container.querySelector(".bear-canvas-notice")).toBeNull();
    expect(course.container.querySelector(".bear-composer-trouble")).toBeNull();
  });
});
