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
import type { PyramidTree } from "../../core/pyramid/pyramid-tree.js";
import { pyramidStrings } from "../../core/pyramid/strings.js";
import { TermIndexContext } from "../../core/terms/context.js";
import { termStrings } from "../../core/terms/strings.js";
import type { TermIndex } from "../../core/terms/term-index.js";

const pyramidMock = vi.hoisted(() => ({ usePyramid: vi.fn() }));
vi.mock("../../core/pyramid/use-pyramid.js", () => ({ usePyramid: pyramidMock.usePyramid }));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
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

const PYRAMID_TREE: PyramidTree = {
  root: { key: "root", label: "离散数学", level: 0, state: "root", children: [] },
  lessonsDone: 6,
  concepts: 7,
  todaySections: 3,
  summary: "学到哪了 · 离散数学 · 学过 6 课 · 7 个知识点 · 今天 +3 节",
};

const SUBJECT = { id: "discrete-math", title: "离散数学" };

describe("StudyPanel 结构 tab", () => {
  beforeEach(() => {
    pyramidMock.usePyramid.mockReset();
    pyramidMock.usePyramid.mockReturnValue({ state: { status: "ready", value: PYRAMID_TREE } });
  });

  function renderSubject(
    subject: { id: string; title: string } | null,
    request: { tab: "structure"; nonce: number } | null = null,
  ): ReturnType<typeof render> {
    return render(
      <StudyTabSwitchContext.Provider value={{ request, open: vi.fn() }}>
        <CourseSubjectContext.Provider value={subject}>
          <StudyPanel pin={PIN} messages={[]} answerPanel={null} pane={createRef()} />
        </CourseSubjectContext.Provider>
      </StudyTabSwitchContext.Provider>,
    );
  }

  it("有科目时多一个「结构」页签，点了画图", async () => {
    const { container } = renderSubject(SUBJECT);
    const tab = screen.getByRole("tab", { name: pyramidStrings.tab });
    await userEvent.click(tab);
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector("svg.bear-pyr")).not.toBeNull();
    expect(pyramidMock.usePyramid).toHaveBeenCalledWith("discrete-math", "离散数学", {
      focus: "auto",
      expandDone: [],
    });
  });

  it("「结构」页签右上能放大，放大出弹框", async () => {
    renderSubject(SUBJECT);
    await userEvent.click(screen.getByRole("tab", { name: pyramidStrings.tab }));
    await userEvent.click(screen.getByRole("button", { name: pyramidStrings.expand }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("没有科目时不出「结构」页签", () => {
    renderSubject(null);
    expect(screen.queryByRole("tab", { name: pyramidStrings.tab })).toBeNull();
  });

  it("放大请求直接落到「结构」页签", () => {
    const { container } = renderSubject(SUBJECT, { tab: "structure", nonce: 1 });
    expect(screen.getByRole("tab", { name: pyramidStrings.tab }).getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector("svg.bear-pyr")).not.toBeNull();
  });
});
