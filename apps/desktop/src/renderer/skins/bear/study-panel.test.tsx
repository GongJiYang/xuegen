import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { StudyPanel } from "./study-panel.js";
import { Thread } from "./slots.js";
import { TodayCardContext } from "./today-context.js";
import { CourseSubjectContext } from "./tiles-context.js";
import { StudyTabSwitchContext } from "./study-slot.js";
import { PIN_HIDDEN_KEY } from "./pin-rail.js";
import type { PinBoard } from "../../core/chat/pin-board.js";
import type { AnswerPanelView } from "../../core/exercise/view.js";
import type { QuestionState } from "../../core/exercise/answer-state.js";
import type { ChatMessage } from "@shared/protocol.js";
import { structureFixture } from "../../core/structure/structure-fixture.js";
import { structureStrings } from "../../core/structure/strings.js";
import { lessonCanvasEntry } from "../../core/lesson-views/registry.js";
import { TermIndexContext } from "../../core/terms/context.js";
import { termStrings } from "../../core/terms/strings.js";
import type { TermIndex } from "../../core/terms/term-index.js";

const structureMock = vi.hoisted(() => ({ useStructure: vi.fn() }));
vi.mock("../../core/structure/use-structure.js", () => ({ useStructure: structureMock.useStructure }));

beforeEach(() => {
  lessonCanvasEntry.on = true;
});

afterEach(() => {
  lessonCanvasEntry.on = false;
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

const PIN: PinBoard = {
  defs: {
    title: "今日要点 · 离散 D1",
    items: [
      { term: "量词顺序", body: "写在前面的先定。" },
      { term: "对偶", body: "两次否定回到原处。" },
    ],
    messageId: "a1",
  },
  questions: { items: ["第一题", "第二题"], messageId: "a2" },
};

function question(index: number, overrides: Partial<QuestionState> = {}): QuestionState {
  return {
    index,
    stem: `第 ${index} 题的题干`,
    draft: "",
    status: "open",
    answer: null,
    feedback: null,
    hints: [],
    followups: [],
    pending: null,
    error: null,
    reported: false,
    ...overrides,
  };
}

function makeView(): AnswerPanelView {
  return {
    round: 1,
    questions: [question(1), question(2)],
    focus: 1,
    onClose: vi.fn(),
    onDraft: vi.fn(),
    onFocus: vi.fn(),
    onSubmit: vi.fn(),
    onHint: vi.fn(),
    onSkip: vi.fn(),
    onFollowup: vi.fn(),
  };
}

function renderPanel(props: {
  answerPanel?: AnswerPanelView | null;
  onOpenAnswers?: (messageId: string, index: number) => void;
}): ReturnType<typeof render> {
  return render(
    <StudyPanel
      pin={PIN}
      messages={[]}
      answerPanel={props.answerPanel ?? null}
      onOpenAnswers={props.onOpenAnswers}
      pane={createRef()}
    />,
  );
}

describe("StudyPanel", () => {
  it("opens on 今日要点 and lists the terms", () => {
    renderPanel({});
    expect(screen.getByRole("tab", { name: "今日要点" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("量词顺序")).toBeTruthy();
    expect(screen.getByText("对偶")).toBeTruthy();
    expect(screen.getByText("本节 2 个术语")).toBeTruthy();
  });

  it("今日要点里的术语公式排成真公式", () => {
    const pin: PinBoard = {
      ...PIN,
      defs: {
        title: PIN.defs?.title ?? "",
        messageId: "a1",
        items: [
          { term: String.raw`求和记号 $\Sigma$`, body: "累加。" },
          { term: String.raw`阶乘与 $n$ 选 $r$`, body: "组合。" },
        ],
      },
    };
    const { container } = render(
      <StudyPanel pin={pin} messages={[]} answerPanel={null} pane={createRef()} />,
    );
    const terms = [...container.querySelectorAll(".bear-pin-defs b")];
    expect(terms).toHaveLength(2);
    for (const term of terms) {
      expect(term.querySelector(".katex")).not.toBeNull();
      expect(term.textContent).not.toContain("$");
    }
  });

  it("switches to 检查理解 when the answer panel becomes open", () => {
    const view = renderPanel({});
    expect(screen.queryByRole("tab", { name: /检查理解/ })?.getAttribute("aria-selected")).toBe("false");
    view.rerender(
      <StudyPanel pin={PIN} messages={[]} answerPanel={makeView()} pane={createRef()} />,
    );
    expect(screen.getByRole("tab", { name: /检查理解/ }).getAttribute("aria-selected")).toBe("true");
    expect(document.querySelector("textarea.bear-ap-input")).toBeTruthy();
  });

  it("lists the pinned questions before the panel opens and opens one at its number", async () => {
    const onOpenAnswers = vi.fn();
    renderPanel({ onOpenAnswers });
    await userEvent.click(screen.getByRole("tab", { name: "检查理解 0 / 2" }));
    expect(screen.getByText("第一题")).toBeTruthy();
    const go = screen.getAllByRole("button", { name: /去回答/ })[1];
    await userEvent.click(go!);
    expect(onOpenAnswers).toHaveBeenCalledWith("a2", 2);
  });

  it("folds to just the 学习栏 button when hidden", async () => {
    renderPanel({});
    await userEvent.click(screen.getByRole("button", { name: "收起" }));
    expect(document.querySelector(".bear-study")).toBeNull();
    const show = document.querySelector(".bear-study-show") as HTMLButtonElement;
    expect(show.textContent).toBe("学习栏");
    await userEvent.click(show!);
    expect(document.querySelector(".bear-study")).not.toBeNull();
  });
});

type MediaListener = (event: MediaQueryListEvent) => void;

function stubMedia(narrow: boolean): (next: boolean) => void {
  let matches = narrow;
  const listeners = new Set<MediaListener>();
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: MediaListener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: MediaListener) => {
      listeners.delete(listener);
    },
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  return (next: boolean) => {
    matches = next;
    act(() => {
      for (const listener of listeners) listener({ matches: next } as MediaQueryListEvent);
    });
  };
}

function canvasMessages(): ChatMessage[] {
  return [
    {
      id: "a-canvas",
      role: "assistant",
      markdown: "",
      streaming: false,
      toolCalls: [
        {
          toolCallId: "t1",
          toolName: "lesson_card",
          argsSummary: "",
          status: "success",
          card: { n: 1, title: "卡 1", covers: [], paragraphs: ["…"], terms: [] },
        },
      ],
    },
  ];
}

function renderForCanvas(messages: ChatMessage[], answerPanel: AnswerPanelView | null = null) {
  return render(
    <StudyPanel pin={PIN} messages={messages} answerPanel={answerPanel} pane={createRef()} />,
  );
}

describe("StudyPanel 窄窗口上课画布", () => {
  it("窗口 1099 宽、画布默认收成竖条；点开不写 localStorage，收起也不写", async () => {
    stubMedia(true);
    renderForCanvas(canvasMessages());
    expect(document.querySelector(".bear-study")).toBeNull();
    const show = document.querySelector(".bear-study-show") as HTMLButtonElement;
    expect(show).not.toBeNull();
    expect(show.textContent).toBe("学习栏");
    await userEvent.click(show);
    const panel = document.querySelector(".bear-study");
    expect(panel).not.toBeNull();
    expect(panel?.hasAttribute("data-canvas-narrow")).toBe(true);
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "收起" }));
    expect(document.querySelector(".bear-study")).toBeNull();
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBeNull();
  });

  it("窗口 1100 宽按用户记住的状态显示", () => {
    stubMedia(false);
    const first = renderForCanvas(canvasMessages());
    expect(first.container.querySelector(".bear-study")).not.toBeNull();
    cleanup();
    window.localStorage.setItem(PIN_HIDDEN_KEY, "1");
    renderForCanvas(canvasMessages());
    expect(document.querySelector(".bear-study")).toBeNull();
    expect(document.querySelector(".bear-study-show")).not.toBeNull();
  });

  it("窗口 1099 宽、对话式不强制收起", () => {
    stubMedia(true);
    const chatMessages: ChatMessage[] = [
      { id: "a-chat", role: "assistant", markdown: "讲解", streaming: false, toolCalls: [] },
    ];
    renderForCanvas(chatMessages);
    expect(document.querySelector(".bear-study")).not.toBeNull();
    expect(document.querySelector(".bear-study-show")).toBeNull();
  });

  it("窄画布收起时收到切到「检查理解」的请求，照样打开并切到该页签", () => {
    stubMedia(true);
    const { container } = render(
      <StudyTabSwitchContext.Provider value={{ request: { tab: "questions", nonce: 1 }, open: vi.fn() }}>
        <StudyPanel pin={PIN} messages={canvasMessages()} answerPanel={null} pane={createRef()} />
      </StudyTabSwitchContext.Provider>,
    );
    expect(container.querySelector(".bear-study")).not.toBeNull();
    expect(screen.getByRole("tab", { name: /检查理解/ }).getAttribute("aria-selected")).toBe("true");
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBeNull();
  });

  it("窄画布收起时「去回答」打开答题栏也把学习栏打开并切到「检查理解」", () => {
    stubMedia(true);
    const view = renderForCanvas(canvasMessages());
    expect(view.container.querySelector(".bear-study")).toBeNull();
    view.rerender(
      <StudyPanel pin={PIN} messages={canvasMessages()} answerPanel={makeView()} pane={createRef()} />,
    );
    expect(view.container.querySelector(".bear-study")).not.toBeNull();
    expect(screen.getByRole("tab", { name: /检查理解/ }).getAttribute("aria-selected")).toBe("true");
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBeNull();
  });

  it("窗口拉宽后恢复用户记住的展开状态", async () => {
    const resize = stubMedia(true);
    window.localStorage.setItem(PIN_HIDDEN_KEY, "0");
    renderForCanvas(canvasMessages());
    expect(document.querySelector(".bear-study")).toBeNull();
    await userEvent.click(document.querySelector(".bear-study-show") as HTMLButtonElement);
    expect(document.querySelector(".bear-study")).not.toBeNull();
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBe("0");
    resize(false);
    expect(document.querySelector(".bear-study")).not.toBeNull();
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBe("0");
  });
});

describe("StudyPanel wiring", () => {
  function thread(today: boolean): ReturnType<typeof render> {
    const element = (
      <Thread
        termReader={null}
        header={null}
        older={null}
        messages={[]}
        thinking={false}
        noModels={false}
        modelsReason={null}
        intro={null}
        systemNotes={[]}
        activity={null}
        pin={PIN}
        renderMessage={() => null}
      />
    );
    return render(
      today ? <TodayCardContext.Provider value={<p>今日卡</p>}>{element}</TodayCardContext.Provider> : element,
    );
  }

  it("draws the study panel beside the transcript", () => {
    const { container } = thread(false);
    expect(container.querySelector(".bear-thread-wrap.has-study .bear-study")).not.toBeNull();
  });

  it("leaves the study panel out on the 今天 page", () => {
    const { container } = thread(true);
    expect(container.querySelector(".bear-study")).toBeNull();
    expect(container.querySelector(".bear-thread-wrap.has-study")).toBeNull();
  });

  it("drops the has-study class while the panel is folded", async () => {
    window.localStorage.setItem(PIN_HIDDEN_KEY, "1");
    const { container } = thread(false);
    expect(container.querySelector(".bear-thread-wrap.has-study")).toBeNull();
    const show = container.querySelector(".bear-study-show") as HTMLButtonElement;
    expect(show).not.toBeNull();
    await userEvent.click(show);
    expect(container.querySelector(".bear-thread-wrap.has-study")).not.toBeNull();
  });
});

const USED_TERM_INDEX: TermIndex = {
  byKey: new Map([
    [
      "全称例示",
      {
        key: "全称例示",
        term: "全称例示",
        en: "universal instantiation",
        definition: "从全称命题推出一个实例。",
        page: "全称例示",
        path: "/wiki/discrete/全称例示.md",
        subjectId: "discrete",
        subjectTitle: "离散数学",
        lesson: "D5",
        date: "2026-11-17",
      },
    ],
  ]),
  keys: ["全称例示"],
};

const USED_MESSAGES: ChatMessage[] = [
  { id: "a-term", role: "assistant", markdown: "全称例示是这一节的核心。", streaming: false, toolCalls: [] },
];

describe("StudyPanel 术语 tab", () => {
  it("adds a 术语 tab with both groups and opens a used term in the body", () => {
    const { container } = render(
      <TermIndexContext.Provider value={USED_TERM_INDEX}>
        <Thread
          termReader={null}
          header={null}
          older={null}
          messages={USED_MESSAGES}
          thinking={false}
          noModels={false}
          modelsReason={null}
          intro={null}
          systemNotes={[]}
          activity={null}
          pin={PIN}
          renderMessage={() => (
            <span className="xg-term" data-term="全称例示" tabIndex={0}>
              全称例示
            </span>
          )}
        />
      </TermIndexContext.Provider>,
    );
    const tab = screen.getByRole("tab", { name: termStrings.tab(3) });
    act(() => {
      tab.click();
    });
    expect(screen.getByText(termStrings.fresh)).toBeTruthy();
    expect(screen.getByText(termStrings.used)).toBeTruthy();
    const row = container.querySelector(".bear-term-usedrow");
    expect(row).not.toBeNull();
    act(() => {
      (row as HTMLElement).click();
    });
    expect(document.querySelector('.xg-term[data-term="全称例示"]')?.hasAttribute("data-open")).toBe(true);
  });
});

const SUBJECT = { id: "discrete-math", title: "离散数学" };

describe("StudyPanel 这节课 tab", () => {
  beforeEach(() => {
    structureMock.useStructure.mockReset();
    structureMock.useStructure.mockReturnValue({
      state: { status: "ready", value: structureFixture() },
    });
  });

  function renderSubject(
    subject: { id: string; title: string } | null,
    request: { tab: "lesson"; nonce: number } | null = null,
  ): ReturnType<typeof render> {
    return render(
      <StudyTabSwitchContext.Provider value={{ request, open: vi.fn() }}>
        <CourseSubjectContext.Provider value={subject}>
          <StudyPanel pin={PIN} messages={[]} answerPanel={null} pane={createRef()} />
        </CourseSubjectContext.Provider>
      </StudyTabSwitchContext.Provider>,
    );
  }

  it("有科目时多一个「这节课」页签，点了画今天这几节和旧知识", async () => {
    const { container } = renderSubject(SUBJECT);
    const tab = screen.getByRole("tab", { name: structureStrings.lessonTab });
    await userEvent.click(tab);
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector(".bear-sl-now .bear-mm-card")).not.toBeNull();
    expect(screen.getByText(structureStrings.prereqTitle)).toBeTruthy();
    expect(structureMock.useStructure).toHaveBeenCalledWith("discrete-math", null);
  });

  it("没有科目时不出「这节课」页签", () => {
    renderSubject(null);
    expect(screen.queryByRole("tab", { name: structureStrings.lessonTab })).toBeNull();
  });

  it("「展开」请求直接落到「这节课」页签", () => {
    const { container } = renderSubject(SUBJECT, { tab: "lesson", nonce: 1 });
    expect(
      screen.getByRole("tab", { name: structureStrings.lessonTab }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(container.querySelector(".bear-sl-now .bear-mm-card")).not.toBeNull();
  });
});
