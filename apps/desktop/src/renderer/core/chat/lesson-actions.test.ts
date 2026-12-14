import { describe, expect, it } from "vitest";
import { strings } from "../strings.js";
import { closeCount, lessonActions } from "./lesson-actions.js";
import { splitActionMarker, withActionMarker } from "./action-marker.js";
import type { ChatMessage } from "@shared/protocol.js";
import { compactStrings } from "../course-compact/strings.js";
import { endStrings } from "./end-strings.js";

const answered: ChatMessage[] = [{ id: "a1", role: "assistant", markdown: "讲解", streaming: false, toolCalls: [] }];

function user(text: string): ChatMessage {
  return { id: "u1", role: "user", markdown: text, streaming: false, toolCalls: [] };
}

const END_BODY = endStrings.prompt("D5", "2026-12-14-01（下课：D5 · 小结待写）");
const END = withActionMarker(END_BODY, "close-finish", { slug: "ctm", title: "离散数学" });

describe("lessonActions", () => {
  it("is empty outside a course session", () => {
    expect(lessonActions(null, answered)).toEqual([]);
  });

  it("is empty before 学根 has answered anything", () => {
    expect(lessonActions("ctm", [])).toEqual([]);
    expect(lessonActions("ctm", [{ ...answered[0]!, markdown: "  " }])).toEqual([]);
  });

  it("offers one 下课 button before the course is closed", () => {
    const actions = lessonActions("ctm", answered);
    expect(actions.map((action) => action.label)).toEqual([endStrings.end]);
    expect(actions[0]?.hint).toBe(endStrings.endHint);
    expect(actions[0]?.end).toBe(true);
  });

  it("puts 只总结 · 只制卡 and the manual 收课 entries in the 下课 menu", () => {
    const [end] = lessonActions("ctm", answered);
    expect(end?.options.map((option) => option.label)).toEqual([
      endStrings.onlySummary,
      endStrings.onlyCards,
      strings.lesson.closePlain,
      strings.lesson.closeNoWiki,
      strings.lesson.closeNoRecord,
    ]);
    expect(splitActionMarker(end?.options[0]?.text ?? "")).toMatchObject({
      action: "summary",
      body: strings.commands.summarizePrompt,
    });
    expect(splitActionMarker(end?.options[1]?.text ?? "")).toMatchObject({
      action: "cards",
      body: strings.cards.draftPrompt,
    });
    expect(splitActionMarker(end?.options[2]?.text ?? "")).toMatchObject({
      action: "close",
      body: strings.commands.endTodayPrompt,
    });
    expect(splitActionMarker(end?.options[3]?.text ?? "").action).toBe("close");
    expect(splitActionMarker(end?.options[4]?.text ?? "")).toMatchObject({
      action: "close-skip",
      body: strings.lesson.noRecordPrompt,
    });
  });

  it("offers 撤销下课 · 制卡 right after a 下课 answer", () => {
    const messages: ChatMessage[] = [user(END), ...answered];
    const actions = lessonActions("ctm", messages);
    expect(actions.map((action) => action.label)).toEqual([endStrings.undo, strings.lesson.cards]);
    expect(splitActionMarker(actions[0]?.text ?? "")).toMatchObject({
      action: "undo-close",
      body: strings.lesson.undoClosePrompt,
    });
    expect(actions[0]?.hint).toBe(strings.lesson.undoCloseHint);
  });

  it("keeps 撤销这次收课 after a manual 收课 answer", () => {
    const messages: ChatMessage[] = [user(withActionMarker("今天学到这里", "close")), ...answered];
    const actions = lessonActions("ctm", messages);
    expect(actions.map((action) => action.label)).toEqual([strings.lesson.undoClose, strings.lesson.cards]);
    expect(splitActionMarker(actions[0]?.text ?? "")).toMatchObject({
      action: "undo-close",
      body: strings.lesson.undoClosePrompt,
    });
  });

  it("sends 撤销 through course_close undo, not the old 「抵消」 step", () => {
    const messages: ChatMessage[] = [user(END), ...answered];
    const body = splitActionMarker(lessonActions("ctm", messages)[0]?.text ?? "").body;
    expect(body).toContain("course_close");
    expect(body).toContain("undo");
    expect(body).not.toContain("抵消");
    expect(body).not.toContain("退回 [ ]");
  });

  it("stays on the 下课 button after 「不记录，直接结束」 (nothing was recorded, so nothing to undo)", () => {
    const noRecord = lessonActions("ctm", answered)[0]?.options[4];
    expect(noRecord?.label).toBe(strings.lesson.closeNoRecord);
    expect(splitActionMarker(noRecord?.text ?? "").action).toBe("close-skip");
    const messages: ChatMessage[] = [user(noRecord?.text ?? ""), ...answered];
    expect(lessonActions("ctm", messages).map((action) => action.label)).toEqual([endStrings.end]);
  });

  it("still offers 撤销这次收课 after 「收课，不写概念页」", () => {
    const noWiki = lessonActions("ctm", answered)[0]?.options[3];
    expect(splitActionMarker(noWiki?.text ?? "").action).toBe("close");
    const messages: ChatMessage[] = [user(noWiki?.text ?? ""), ...answered];
    expect(lessonActions("ctm", messages).map((action) => action.label)).toEqual([
      strings.lesson.undoClose,
      strings.lesson.cards,
    ]);
  });

  it("stays on the 下课 button when the last user message was not a close", () => {
    const messages: ChatMessage[] = [
      user(END),
      ...answered,
      user("再问一个"),
      { id: "a2", role: "assistant", markdown: "继续讲", streaming: false, toolCalls: [] },
    ];
    expect(lessonActions("ctm", messages).map((action) => action.label)).toEqual([endStrings.end]);
  });
});

describe("lessonActions 下课后接着学", () => {
  const closed: ChatMessage[] = [user(END), ...answered];

  it("puts 接着学 Dn → first with an ahead marker", () => {
    const actions = lessonActions("ctm", closed, "D6");
    expect(actions.map((action) => action.label)).toEqual([
      compactStrings.ahead("D6"),
      endStrings.undo,
      strings.lesson.cards,
    ]);
    expect(actions[0]?.label).toBe("接着学 D6 →");
    expect(splitActionMarker(actions[0]?.text ?? "")).toMatchObject({
      action: "ahead",
      body: compactStrings.aheadPrompt("D6"),
    });
  });

  it("stays with 撤销下课 · 制卡 when there is no next lesson", () => {
    expect(lessonActions("ctm", closed, null).map((action) => action.label)).toEqual([
      endStrings.undo,
      strings.lesson.cards,
    ]);
  });

  it("ignores next when the course has not been closed yet", () => {
    expect(lessonActions("ctm", answered, "D6").map((action) => action.label)).toEqual([endStrings.end]);
  });
});

describe("closeCount", () => {
  it("counts answered closes and skips one with no answer yet", () => {
    expect(closeCount([user(withActionMarker("今天学到这里", "close")), ...answered])).toBe(1);
    const twice: ChatMessage[] = [
      user(withActionMarker("今天学到这里", "close")),
      ...answered,
      user(withActionMarker("接着学下一节 D6：照 course 技能做", "ahead")),
      ...answered,
      user(withActionMarker("今天学到这里", "close")),
      ...answered,
    ];
    expect(closeCount(twice)).toBe(2);
    expect(closeCount([...twice, user(withActionMarker("今天学到这里", "close"))])).toBe(2);
  });

  it("counts 下课 as a close", () => {
    expect(closeCount([user(END), ...answered])).toBe(1);
  });
});
