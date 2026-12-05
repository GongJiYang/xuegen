/**
 * MessageRenderer exercise routing (B10): a `> [!question]` callout becomes the
 * Exercise slot, numbered 1-based within the message, and its buttons report the
 * same question number back through the callbacks.
 */

import { describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach } from "vitest";
import { MessageRenderer } from "./message-renderer.js";
import { strings } from "../strings.js";
import { domainAskMessage } from "../board/domain.js";
import { withActionMarker, withPreface } from "./action-marker.js";
import type { ChatMessage } from "@shared/protocol.js";
import type {
  AssistantMessageProps,
  ContentRenderers,
  ExerciseProps,
  SkinSlots,
  UserMessageProps,
} from "../../skins/contract.js";

afterEach(cleanup);

/**
 * A minimal in-test skin. Core must not import a real skin (eslint enforces the
 * dependency direction), so this test double renders only what the routing
 * assertions inspect.
 */
function FakeExercise({ title, nodes, renderContent, onAnswer, onHint, onSkip }: ExerciseProps) {
  return (
    <section>
      <h3>{title || strings.content.exerciseTitle}</h3>
      {nodes.map((node, index) => (
        <div key={index}>{renderContent(node)}</div>
      ))}
      <button type="button" onClick={onSkip}>
        {strings.content.exerciseSkip}
      </button>
      <button type="button" onClick={onHint}>
        {strings.content.exerciseHint}
      </button>
      <button type="button" onClick={onAnswer}>
        {strings.content.exerciseAnswer}
      </button>
    </section>
  );
}

function FakeUser({ body, actionLabel }: UserMessageProps) {
  return (
    <div>
      <span data-testid="user-body">{body}</span>
      {actionLabel && <span data-testid="user-action">{actionLabel}</span>}
    </div>
  );
}

function FakeAssistant({ nodes, streaming, renderContent }: AssistantMessageProps) {
  return (
    <div>
      {nodes.map((node, index) => (
        <div key={index}>{renderContent(node, streaming)}</div>
      ))}
    </div>
  );
}

const fakeSlots = {
  Exercise: FakeExercise,
  AssistantMessage: FakeAssistant,
  UserMessage: FakeUser,
  ToolActivity: () => null,
} as unknown as SkinSlots;

const fakeContent: ContentRenderers = { Node: () => null };

function assistant(markdown: string): ChatMessage {
  return { id: "a1", role: "assistant", markdown, streaming: false, toolCalls: [] };
}

function renderMessage(markdown: string, handlers: {
  answer?: (n: number) => void;
  hint?: (n: number) => void;
  skip?: (n: number) => void;
} = {}): void {
  render(
    <MessageRenderer
      slots={fakeSlots}
      content={fakeContent}
      message={assistant(markdown)}
      thinking={false}
      onRetry={() => undefined}
      onExerciseAnswer={handlers.answer ?? (() => undefined)}
      onExerciseHint={handlers.hint ?? (() => undefined)}
      onExerciseSkip={handlers.skip ?? (() => undefined)}
    />,
  );
}

describe("MessageRenderer user message", () => {
  it("strips the 总控 refresh note before the user sees it", () => {
    render(
      <MessageRenderer
        slots={fakeSlots}
        content={fakeContent}
        message={{
          id: "u1",
          role: "user",
          markdown: `${strings.chat.controlRefreshNote} 今天的进度怎么样？`,
          streaming: false,
          toolCalls: [],
        }}
        thinking={false}
        onRetry={() => undefined}
        onExerciseAnswer={() => undefined}
        onExerciseHint={() => undefined}
        onExerciseSkip={() => undefined}
      />,
    );
    const body = screen.getByTestId("user-body").textContent ?? "";
    expect(body).toBe("今天的进度怎么样？");
    expect(body).not.toContain(strings.chat.controlRefreshNote);
  });

  it("still strips the course refresh note", () => {
    render(
      <MessageRenderer
        slots={fakeSlots}
        content={fakeContent}
        message={{
          id: "u2",
          role: "user",
          markdown: `${strings.chat.refreshNote} 接着上次`,
          streaming: false,
          toolCalls: [],
        }}
        thinking={false}
        onRetry={() => undefined}
        onExerciseAnswer={() => undefined}
        onExerciseHint={() => undefined}
        onExerciseSkip={() => undefined}
      />,
    );
    expect(screen.getByTestId("user-body").textContent).toBe("接着上次");
  });

  it("shows a 领域 question as the user typed it, not folded", () => {
    render(
      <MessageRenderer
        slots={fakeSlots}
        content={fakeContent}
        message={{
          id: "u3",
          role: "user",
          markdown: domainAskMessage("ctm", "计算思维", "闭包是什么"),
          streaming: false,
          toolCalls: [],
        }}
        thinking={false}
        onRetry={() => undefined}
        onExerciseAnswer={() => undefined}
        onExerciseHint={() => undefined}
        onExerciseSkip={() => undefined}
      />,
    );
    const body = screen.getByTestId("user-body").textContent ?? "";
    expect(body).toBe("闭包是什么");
    expect(body).not.toContain("/skill:domain");
    expect(document.querySelector("details")).toBeNull();
  });
});

describe("MessageRenderer preface", () => {
  it("renders a staged preface as its own folded line above the user's words", () => {
    const preface = withActionMarker("开始今天的课", "open", { slug: "epp", title: "离散" });
    render(
      <MessageRenderer
        slots={fakeSlots}
        content={fakeContent}
        message={{
          id: "u-preface",
          role: "user",
          markdown: withPreface(preface, "我先问个问题"),
          streaming: false,
          toolCalls: [],
        }}
        thinking={false}
        onRetry={() => undefined}
        onExerciseAnswer={() => undefined}
        onExerciseHint={() => undefined}
        onExerciseSkip={() => undefined}
      />,
    );
    expect(screen.getAllByTestId("user-body").map((node) => node.textContent)).toEqual([
      "开始今天的课",
      "我先问个问题",
    ]);
    expect(screen.getByTestId("user-action").textContent).toBe("开今天的课 · 离散");
  });
});

describe("MessageRenderer skill notes and handoff preface", () => {
  function renderUser(markdown: string): void {
    render(
      <MessageRenderer
        slots={fakeSlots}
        content={fakeContent}
        message={{ id: "u-skill", role: "user", markdown, streaming: false, toolCalls: [] }}
        thinking={false}
        onRetry={() => undefined}
        onExerciseAnswer={() => undefined}
        onExerciseHint={() => undefined}
        onExerciseSkip={() => undefined}
      />,
    );
  }

  it("drops a note that follows the /skill command instead of showing it", () => {
    renderUser(`/skill:reading ${strings.chat.controlRefreshNote} 陪读这一章⟦xuegen:accompany⟧`);
    expect(screen.getByTestId("user-action").textContent).toBe(strings.actions.accompany);
    expect(screen.getByTestId("user-body").textContent).not.toContain(strings.chat.controlRefreshNote);
  });

  it("folds an expanded skill with yesterday's handoff into two labelled blocks", () => {
    const markdown = [
      '<skill name="cycle-plan">技能正文</skill>',
      "",
      "（以下是脚本整理的昨天交接）",
      "",
      "交接内容",
      "⟦xuegen:handoff⟧",
      "",
      "给出今天的简报",
      "⟦xuegen:brief⟧",
    ].join("\n");
    renderUser(markdown);
    expect(screen.getAllByTestId("user-action").map((node) => node.textContent)).toEqual([
      strings.actions.handoff,
      strings.actions.brief,
    ]);
  });
});

describe("MessageRenderer exercise routing", () => {
  it("routes a question callout to the Exercise slot", () => {
    renderMessage("> [!question] 检查理解\n> X 是多少？\n");
    expect(screen.getByRole("heading", { name: strings.content.exerciseTitle })).toBeTruthy();
    expect(screen.queryByText(strings.content.exerciseHint)).toBeTruthy();
  });

  it("numbers multiple questions within one message, 1-based", () => {
    const hint = vi.fn();
    renderMessage(
      "> [!question] 检查理解\n> 第一题\n\n> [!question] 检查理解\n> 第二题\n",
      { hint },
    );
    const hintButtons = screen.getAllByRole("button", { name: strings.content.exerciseHint });
    expect(hintButtons).toHaveLength(2);
    fireEvent.click(hintButtons[1]!);
    expect(hint).toHaveBeenCalledWith(2);
  });

  it("reports the question number through answer and skip", () => {
    const answer = vi.fn();
    const skip = vi.fn();
    renderMessage("> [!question] 检查理解\n> 只有一题\n", { answer, skip });
    fireEvent.click(screen.getByRole("button", { name: strings.content.exerciseAnswer }));
    fireEvent.click(screen.getByRole("button", { name: strings.content.exerciseSkip }));
    expect(answer).toHaveBeenCalledWith(1);
    expect(skip).toHaveBeenCalledWith(1);
  });

  it("does not route a non-question callout to Exercise", () => {
    renderMessage("> [!note] 提示\n> 这只是一个提示\n");
    expect(screen.queryByRole("button", { name: strings.content.exerciseAnswer })).toBeNull();
  });
});
