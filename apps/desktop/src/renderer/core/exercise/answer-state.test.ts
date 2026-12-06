import { describe, expect, it } from "vitest";
import {
  answerReducer,
  initialAnswerPanel,
  priorText,
  settledUnreported,
  type AnswerPanelState,
  type Round,
} from "./answer-state.js";

function opened(): AnswerPanelState {
  return answerReducer(initialAnswerPanel, {
    kind: "open",
    key: "m1",
    round: 2,
    stems: ["第一题", "第二题"],
    focus: 1,
  });
}

function roundOf(state: AnswerPanelState): Round {
  const round = state.rounds.m1;
  if (!round) throw new Error("missing round");
  return round;
}

describe("answerReducer", () => {
  it("creates a round on open and keeps it when reopened", () => {
    const state = opened();
    const round = roundOf(state);
    expect(round.round).toBe(2);
    expect(round.questions.map((q) => q.stem)).toEqual(["第一题", "第二题"]);
    expect(round.questions[0]?.status).toBe("open");
    expect(state.openKey).toBe("m1");
    expect(state.focus).toBe(1);

    const graded = answerReducer(
      answerReducer(state, { kind: "submit", index: 1 }),
      { kind: "graded", index: 1, verdict: "right", text: "好" },
    );
    const reopened = answerReducer(answerReducer(graded, { kind: "close" }), {
      kind: "open",
      key: "m1",
      round: 2,
      stems: ["第一题", "第二题"],
      focus: 2,
    });
    expect(roundOf(reopened).questions[0]?.status).toBe("right");
    expect(roundOf(reopened).questions[0]?.feedback).toBe("好");
  });

  it("ignores submit when the draft is blank", () => {
    const state = opened();
    expect(answerReducer(state, { kind: "submit", index: 1 })).toBe(state);
    const spaced = answerReducer(state, { kind: "draft", index: 1, text: "   " });
    expect(answerReducer(spaced, { kind: "submit", index: 1 })).toBe(spaced);
  });

  it("moves a submitted question to grading then graded", () => {
    const drafted = answerReducer(opened(), { kind: "draft", index: 1, text: " 42 " });
    const submitted = answerReducer(drafted, { kind: "submit", index: 1 });
    expect(roundOf(submitted).questions[0]?.status).toBe("grading");
    expect(roundOf(submitted).questions[0]?.answer).toBe("42");
    expect(roundOf(submitted).questions[0]?.pending).toBe("grade");

    const graded = answerReducer(submitted, {
      kind: "graded",
      index: 1,
      verdict: "partial",
      text: "答案对一半",
    });
    expect(roundOf(graded).questions[0]?.status).toBe("partial");
    expect(roundOf(graded).questions[0]?.feedback).toBe("答案对一半");
    expect(roundOf(graded).questions[0]?.pending).toBeNull();
  });

  it("treats an unrecognized verdict as partial", () => {
    const drafted = answerReducer(opened(), { kind: "draft", index: 1, text: "x" });
    const submitted = answerReducer(drafted, { kind: "submit", index: 1 });
    const graded = answerReducer(submitted, { kind: "graded", index: 1, verdict: null, text: "?" });
    expect(roundOf(graded).questions[0]?.status).toBe("partial");
  });

  it("keeps the draft and reopens a failed grade", () => {
    const drafted = answerReducer(opened(), { kind: "draft", index: 1, text: "我的答案" });
    const submitted = answerReducer(drafted, { kind: "submit", index: 1 });
    const failed = answerReducer(submitted, { kind: "failed", index: 1, error: "网络断了" });
    const q = roundOf(failed).questions[0];
    expect(q?.status).toBe("open");
    expect(q?.pending).toBeNull();
    expect(q?.error).toBe("网络断了");
    expect(q?.draft).toBe("我的答案");
  });

  it("appends hints and clears pending", () => {
    const first = answerReducer(
      answerReducer(opened(), { kind: "hint-requested", index: 1 }),
      { kind: "hinted", index: 1, text: "想想定义" },
    );
    const second = answerReducer(
      answerReducer(first, { kind: "hint-requested", index: 1 }),
      { kind: "hinted", index: 1, text: "再看例题" },
    );
    expect(roundOf(second).questions[0]?.hints).toEqual(["想想定义", "再看例题"]);
    expect(roundOf(second).questions[0]?.pending).toBeNull();
  });

  it("strips a leading 提示： from model hints", () => {
    const hinted = answerReducer(
      answerReducer(opened(), { kind: "hint-requested", index: 1 }),
      { kind: "hinted", index: 1, text: "提示：先看定义" },
    );
    expect(roundOf(hinted).questions[0]?.hints).toEqual(["先看定义"]);
  });

  it("records a followup and its reply", () => {
    const asked = answerReducer(opened(), { kind: "followup", index: 1, ask: "为什么" });
    expect(roundOf(asked).questions[0]?.pending).toBe("followup");
    const replied = answerReducer(asked, { kind: "followed-up", index: 1, reply: "因为定义" });
    expect(roundOf(replied).questions[0]?.followups).toEqual([{ ask: "为什么", reply: "因为定义" }]);
    expect(roundOf(replied).questions[0]?.pending).toBeNull();
  });

  it("marks a question skipped", () => {
    const skipped = answerReducer(opened(), { kind: "skip", index: 2 });
    expect(roundOf(skipped).questions[1]?.status).toBe("skipped");
    expect(roundOf(skipped).questions[1]?.pending).toBeNull();
  });

  it("excludes reported questions from settledUnreported", () => {
    const graded = answerReducer(
      answerReducer(opened(), { kind: "draft", index: 1, text: "x" }),
      { kind: "submit", index: 1 },
    );
    const settled = answerReducer(graded, { kind: "graded", index: 1, verdict: "right", text: "好" });
    const skipped = answerReducer(settled, { kind: "skip", index: 2 });
    const round = roundOf(skipped);
    expect(settledUnreported(round).map((q) => q.index)).toEqual([1, 2]);

    const reported = answerReducer(skipped, { kind: "reported", key: "m1", indexes: [1] });
    expect(settledUnreported(roundOf(reported)).map((q) => q.index)).toEqual([2]);
  });

  it("resets to the initial state", () => {
    expect(answerReducer(opened(), { kind: "reset" })).toEqual(initialAnswerPanel);
  });

  it("returns the state unchanged without an open round", () => {
    expect(answerReducer(initialAnswerPanel, { kind: "draft", index: 1, text: "x" })).toBe(
      initialAnswerPanel,
    );
  });
});

describe("priorText", () => {
  it("joins the existing exchanges into plain text", () => {
    const state = answerReducer(opened(), { kind: "draft", index: 1, text: "答案" });
    const submitted = answerReducer(state, { kind: "submit", index: 1 });
    const graded = answerReducer(submitted, { kind: "graded", index: 1, verdict: "partial", text: "差不多" });
    const hinted = answerReducer(
      answerReducer(graded, { kind: "hint-requested", index: 1 }),
      { kind: "hinted", index: 1, text: "提示一" },
    );
    const asked = answerReducer(hinted, { kind: "followup", index: 1, ask: "问" });
    const replied = answerReducer(asked, { kind: "followed-up", index: 1, reply: "答" });
    expect(priorText(roundOf(replied).questions[0]!)).toBe(
      ["学生的答案：答案", "批改：差不多", "提示：提示一", "追问：问 → 答"].join("\n"),
    );
  });

  it("omits missing parts", () => {
    expect(priorText(roundOf(opened()).questions[0]!)).toBe("");
  });
});
