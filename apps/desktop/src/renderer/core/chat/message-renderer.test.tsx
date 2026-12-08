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
import { bookStrings } from "../shelf-book/strings.js";
import { withActionMarker, withPreface } from "./action-marker.js";
import type { ChatMessage } from "@shared/protocol.js";
import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import type {
  AssistantMessageProps,
  ContentRenderers,
  ExerciseProps,
  SkinSlots,
  UserMessageProps,
} from "../../skins/contract.js";
import type { ContentNode } from "../content/nodes.js";
import { TermIndexContext, useTermMarks } from "../terms/context.js";
import { buildTermIndex } from "../terms/term-index.js";

afterEach(cleanup);

/**
 * A minimal in-test skin. Core must not import a real skin (eslint enforces the
 * dependency direction), so this test double renders only what the routing
 * assertions inspect.
 */
function FakeExercise({ title, nodes, renderContent, index, status, onOpen }: ExerciseProps) {
  return (
    <section>
      <h3>{title || strings.content.exerciseTitle}</h3>
      {nodes.map((node, i) => (
        <div key={i}>{renderContent(node)}</div>
      ))}
      <span data-testid={`status-${index}`}>{status}</span>
      <button type="button" onClick={onOpen}>
        {"打开答题栏"}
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

function renderMessage(
  markdown: string,
  handlers: { open?: (n: number) => void; status?: (n: number) => "open" | "partial" } = {},
): void {
  render(
    <MessageRenderer
      slots={fakeSlots}
      content={fakeContent}
      message={assistant(markdown)}
      thinking={false}
      onRetry={() => undefined}
      exerciseStatus={handlers.status ?? (() => "open")}
      onExerciseOpen={handlers.open ?? (() => undefined)}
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
        exerciseStatus={() => "open"}
        onExerciseOpen={() => undefined}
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
        exerciseStatus={() => "open"}
        onExerciseOpen={() => undefined}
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
        exerciseStatus={() => "open"}
        onExerciseOpen={() => undefined}
      />,
    );
    const body = screen.getByTestId("user-body").textContent ?? "";
    expect(body).toBe("闭包是什么");
    expect(body).not.toContain("/skill:domain");
    expect(document.querySelector("details")).toBeNull();
  });

  it("shows a 书的会话 question as the user typed it, not folded", () => {
    render(
      <MessageRenderer
        slots={fakeSlots}
        content={fakeContent}
        message={{
          id: "u4",
          role: "user",
          markdown: withActionMarker(
            `${bookStrings.ask("算法", "algorithms")}这本书第 1 节讲什么？`,
            "book",
            { slug: "algorithms", title: "算法" },
          ),
          streaming: false,
          toolCalls: [],
        }}
        thinking={false}
        onRetry={() => undefined}
        exerciseStatus={() => "open"}
        onExerciseOpen={() => undefined}
      />,
    );
    const body = screen.getByTestId("user-body").textContent ?? "";
    expect(body).toBe("这本书第 1 节讲什么？");
    expect(body).not.toContain("/skill:reading");
    // The folded 「书的会话 · 算法」 label must not be there either.
    expect(screen.queryByTestId("user-action")).toBeNull();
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
        exerciseStatus={() => "open"}
        onExerciseOpen={() => undefined}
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
        exerciseStatus={() => "open"}
        onExerciseOpen={() => undefined}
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
    expect(screen.getByTestId("status-1").textContent).toBe("open");
  });

  it("numbers multiple questions within one message, 1-based", () => {
    const open = vi.fn();
    renderMessage(
      "> [!question] 检查理解\n> 第一题\n\n> [!question] 检查理解\n> 第二题\n",
      { open },
    );
    const buttons = screen.getAllByRole("button", { name: "打开答题栏" });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]!);
    expect(open).toHaveBeenCalledWith(2);
  });

  it("passes each question's status through", () => {
    const status = vi.fn((n: number): "open" | "partial" => (n === 2 ? "partial" : "open"));
    renderMessage("> [!question] 检查理解\n> 第一题\n\n> [!question] 检查理解\n> 第二题\n", {
      status,
    });
    expect(screen.getByTestId("status-1").textContent).toBe("open");
    expect(screen.getByTestId("status-2").textContent).toBe("partial");
    expect(status).toHaveBeenCalledWith(1);
  });

  it("does not route a non-question callout to Exercise", () => {
    renderMessage("> [!note] 提示\n> 这只是一个提示\n");
    expect(screen.queryByRole("button", { name: "打开答题栏" })).toBeNull();
  });
});

describe("MessageRenderer term plan", () => {
  it("gives each rendered content block the terms planned for it", () => {
    const seen: (ReadonlySet<string> | null)[] = [];
    function Probe({ node }: { node: ContentNode }) {
      seen.push(useTermMarks(node));
      return null;
    }
    const content: ContentRenderers = { Node: Probe };
    const term: DomainTerm = {
      term: "全称例示",
      en: null,
      path: "/wiki/全称例示.md",
      page: "全称例示",
      kind: "page",
      definition: null,
    };
    const glossary: DomainGlossary = {
      subject: "logic",
      title: "逻辑",
      summary: null,
      groups: [],
      other: [term],
    };
    const index = buildTermIndex([glossary]);

    render(
      <TermIndexContext.Provider value={index}>
        <MessageRenderer
          slots={fakeSlots}
          content={content}
          message={assistant("先讲全称例示，再说别的。")}
          thinking={false}
          onRetry={() => undefined}
          exerciseStatus={() => "open"}
          onExerciseOpen={() => undefined}
        />
      </TermIndexContext.Provider>,
    );

    expect(seen.some((marks) => marks?.has("全称例示") === true)).toBe(true);
  });
});
