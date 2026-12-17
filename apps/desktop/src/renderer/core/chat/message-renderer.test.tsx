/**
 * MessageRenderer exercise routing (B10): a `> [!question]` callout becomes the
 * Exercise slot, numbered 1-based within the message, and its buttons report the
 * same question number back through the callbacks.
 */

import { describe, expect, it, vi } from "vitest";
import { useContext } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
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
import { TermIndexContext, TermScopeContext, useTermMarks } from "../terms/context.js";
import type { AnswerScope } from "../terms/answer-subjects.js";
import { buildTermIndex } from "../terms/term-index.js";
import { AskContext } from "./ask-context.js";
import { ContentActionsContext } from "../content/actions.js";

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

  function scopedTerm(subject: string, name: string): DomainTerm {
    return { term: name, en: null, path: `/wiki/${subject}/${name}.md`, page: name, kind: "term", definition: null };
  }

  const SCOPE: AnswerScope = {
    glossaries: [
      { subject: "jia", title: "科目甲", summary: null, groups: [], other: [scopedTerm("jia", "实现")] },
      { subject: "yi", title: "科目乙", summary: null, groups: [], other: [scopedTerm("yi", "实现"), scopedTerm("yi", "谓词")] },
    ],
    names: { jia: ["科目甲"], yi: ["科目乙"] },
  };

  function planInScope(markdown: string): (ReadonlySet<string> | null)[] {
    const seen: (ReadonlySet<string> | null)[] = [];
    function Probe({ node }: { node: ContentNode }) {
      seen.push(useTermMarks(node));
      return null;
    }
    render(
      <TermScopeContext.Provider value={SCOPE}>
        <MessageRenderer
          slots={fakeSlots}
          content={{ Node: Probe }}
          message={assistant(markdown)}
          thinking={false}
          onRetry={() => undefined}
          exerciseStatus={() => "open"}
          onExerciseOpen={() => undefined}
        />
      </TermScopeContext.Provider>,
    );
    return seen;
  }

  it("总控里讲别的领域时不标术语", () => {
    const seen = planInScope("JEPA 论文里的实现思路。");
    expect(seen.some((marks) => marks !== null && marks.size > 0)).toBe(false);
  });

  it("总控里讲某科目时才按那一科的词表标", () => {
    const seen = planInScope("科目乙里讲谓词，也讲实现。");
    const flat = seen.flatMap((marks) => (marks === null ? [] : [...marks]));
    expect(flat.sort()).toEqual(["实现", "谓词"]);
  });
});

describe("MessageRenderer smooth reveal", () => {
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;
  let callbacks = new Map<number, FrameRequestCallback>();
  let nextId = 1;

  /** Run the frames the hook has scheduled, as the browser would. */
  function frame(now: number): void {
    const current = [...callbacks.values()];
    callbacks.clear();
    act(() => {
      for (const callback of current) callback(now);
    });
  }

  beforeEach(() => {
    callbacks = new Map();
    nextId = 1;
    globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      const id = nextId++;
      callbacks.set(id, callback);
      return id;
    }) as typeof requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => {
      callbacks.delete(id);
    }) as typeof cancelAnimationFrame;
  });

  afterEach(() => {
    // Unmount while the stubbed frames are still installed, then restore.
    cleanup();
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
  });

  it("keeps revealing after streaming stops instead of showing the rest at once", () => {
    const markdown = "a".repeat(300);
    const answers: AssistantMessageProps[] = [];
    function RecordingAssistant(props: AssistantMessageProps) {
      answers.push(props);
      return null;
    }
    const slots = { ...fakeSlots, AssistantMessage: RecordingAssistant } as unknown as SkinSlots;
    const view = (streaming: boolean) => (
      <MessageRenderer
        slots={slots}
        content={fakeContent}
        message={{ id: "a1", role: "assistant", markdown, streaming, toolCalls: [] }}
        thinking={false}
        onRetry={() => undefined}
        exerciseStatus={() => "open"}
        onExerciseOpen={() => undefined}
      />
    );
    const shownLength = (): number => {
      const first = answers[answers.length - 1]?.nodes[0];
      return first !== undefined && first.kind === "markdown" ? first.markdown.length : -1;
    };

    const { rerender } = render(view(true));
    frame(0);
    frame(1000);
    const partial = shownLength();
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(markdown.length);
    expect(answers[answers.length - 1]?.streaming).toBe(true);

    // The answer stops arriving: the visible text must not jump to the full text.
    rerender(view(false));
    expect(shownLength()).toBe(partial);
    expect(answers[answers.length - 1]?.streaming).toBe(false);

    frame(1016);
    frame(1200);
    expect(shownLength()).toBeGreaterThan(partial);
    expect(shownLength()).toBeLessThan(markdown.length);

    // About half a second after streaming stopped, the tail has caught up.
    frame(1600);
    expect(shownLength()).toBe(markdown.length);
  });
});

describe("MessageRenderer retract wiring", () => {
  it("passes onRetract through to the assistant slot", () => {
    const seen: AssistantMessageProps[] = [];
    function RecordingAssistant(props: AssistantMessageProps) {
      seen.push(props);
      return null;
    }
    const slots = { ...fakeSlots, AssistantMessage: RecordingAssistant } as unknown as SkinSlots;
    const onRetract = vi.fn();
    render(
      <MessageRenderer
        slots={slots}
        content={fakeContent}
        message={assistant("答案")}
        thinking={false}
        onRetry={() => undefined}
        onRetract={onRetract}
        exerciseStatus={() => "open"}
        onExerciseOpen={() => undefined}
      />,
    );
    expect(seen.at(-1)?.onRetract).toBe(onRetract);
  });
});

describe("MessageRenderer 问你一下 (#196)", () => {
  const askMessage: ChatMessage = {
    id: "a-ask",
    role: "assistant",
    markdown: "我先对照了周期页。",
    streaming: false,
    toolCalls: [
      {
        toolCallId: "t-ask",
        toolName: "ask_user",
        argsSummary: "",
        status: "success",
        ask: { question: "怎么改？", options: [{ label: "对调", recommended: true }, { label: "先不改" }] },
      },
    ],
  };

  function recordingSlots(): { slots: SkinSlots; seen: AssistantMessageProps[] } {
    const seen: AssistantMessageProps[] = [];
    function RecordingAssistant(props: AssistantMessageProps) {
      seen.push(props);
      return null;
    }
    return { slots: { ...fakeSlots, AssistantMessage: RecordingAssistant } as unknown as SkinSlots, seen };
  }

  it("有 AskContext 且这条消息带 ask_user 时把卡片交给 AssistantMessage", () => {
    const { slots, seen } = recordingSlots();
    const answer = vi.fn();
    const send = vi.fn();
    render(
      <AskContext.Provider value={{ messages: [askMessage], answer, send }}>
        <MessageRenderer
          slots={slots}
          content={fakeContent}
          message={askMessage}
          thinking={false}
          onRetry={() => undefined}
          exerciseStatus={() => "open"}
          onExerciseOpen={() => undefined}
        />
      </AskContext.Provider>,
    );
    const ask = seen.at(-1)?.ask;
    expect(ask?.card.toolCallId).toBe("t-ask");
    expect(ask?.card.state).toBe("waiting");
    expect(ask?.onPick).toBe(answer);
    expect(ask?.onSend).toBe(send);
  });

  it("没有 AskContext 时 ask 为 null", () => {
    const { slots, seen } = recordingSlots();
    render(
      <MessageRenderer
        slots={slots}
        content={fakeContent}
        message={askMessage}
        thinking={false}
        onRetry={() => undefined}
        exerciseStatus={() => "open"}
        onExerciseOpen={() => undefined}
      />,
    );
    expect(seen.at(-1)?.ask ?? null).toBeNull();
  });
});

describe("MessageRenderer article card wiring", () => {
  function Probe() {
    const actions = useContext(ContentActionsContext);
    return <span data-testid="article">{actions?.article?.file ?? "none"}</span>;
  }

  function renderAnswer(lastAnswer: boolean, onTrashed?: () => void): void {
    render(
      <MessageRenderer
        slots={fakeSlots}
        content={{ Node: Probe }}
        message={assistant("文章写好了")}
        thinking={false}
        onRetry={() => undefined}
        exerciseStatus={() => "open"}
        onExerciseOpen={() => undefined}
        onPrompt={() => undefined}
        sessionFile="/sessions/x.jsonl"
        lastAnswer={lastAnswer}
        onTrashed={onTrashed}
      />,
    );
  }

  it("gives the latest answer the current session file", () => {
    renderAnswer(true, () => undefined);
    expect(screen.getByTestId("article").textContent).toBe("/sessions/x.jsonl");
  });

  it("gives an older answer no trash actions", () => {
    renderAnswer(false, () => undefined);
    expect(screen.getByTestId("article").textContent).toBe("none");
  });

  it("offers no 移到回收站 actions when the shell passes no onTrashed", () => {
    renderAnswer(true);
    expect(screen.getByTestId("article").textContent).toBe("none");
  });
});
