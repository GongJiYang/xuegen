import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import type { CourseSummary } from "@shared/data-protocol.js";
import type { CourseTodayLesson } from "@shared/course-today.js";
import { withActionMarker, withPreface } from "../chat/action-marker.js";
import { compactStrings } from "../course-compact/strings.js";
import { resumePrompt, studyPrompt } from "../today.js";
import { currentSessionLessonId, lessonIdFromMessages, lessonIdFromTitle, splitLessonTitle } from "./session-lesson.js";

function user(markdown: string): ChatMessage {
  return { id: "u1", role: "user", markdown, streaming: false, toolCalls: [] };
}

function assistant(markdown: string): ChatMessage {
  return { id: "a1", role: "assistant", markdown, streaming: false, toolCalls: [] };
}

const course = {
  slug: "ctm",
  title: "CTM",
  weekLabel: null,
  week: { done: 0, total: 0, tasks: [] },
  overall: { done: 0, total: 0 },
  lastRecord: null,
  nextSession: null,
  styleHint: null,
  archived: false,
  archivedOn: null,
} as CourseSummary;

function lesson(id: string, date = "2026-12-15"): CourseTodayLesson {
  return {
    id,
    date,
    plannedDate: date,
    kind: "new",
    content: `第 ${id} 课`,
    material: "书",
    doneWhen: "能复述",
    done: false,
  };
}

function opened(id: string): ChatMessage {
  return user(withActionMarker(studyPrompt(course, lesson(id)), "open", course));
}

function resumed(id: string): ChatMessage {
  return user(withActionMarker(resumePrompt({ course, nextSession: null }, lesson(id)), "resume", course));
}

function ahead(id: string): ChatMessage {
  return user(withActionMarker(compactStrings.aheadPrompt(id), "ahead"));
}

describe("currentSessionLessonId", () => {
  it("reads the lesson from marked study, resume, and ahead messages", () => {
    expect(lessonIdFromMessages([opened("D8")])).toBe("D8");
    expect(lessonIdFromMessages([resumed("D6")])).toBe("D6");
    expect(lessonIdFromMessages([ahead("D7")])).toBe("D7");
  });

  it("recognizes ids beyond Dn: L2, 第3讲, R1-D2", () => {
    expect(lessonIdFromMessages([opened("L2")])).toBe("L2");
    expect(lessonIdFromMessages([opened("第3讲")])).toBe("第3讲");
    expect(lessonIdFromMessages([resumed("R1-D2")])).toBe("R1-D2");
  });

  it("uses the last lesson-bearing action message and ignores undo-close", () => {
    expect(
      lessonIdFromMessages([
        opened("D6"),
        assistant("讲完了"),
        ahead("D7"),
        assistant("D7 讲完了"),
        user(withActionMarker("撤销下课", "undo-close")),
        assistant("撤销了"),
      ]),
    ).toBe("D7");
  });

  it("reads the opening message folded in front of the learner's own words", () => {
    const folded = user(withPreface(withActionMarker(studyPrompt(course, lesson("D8")), "open", course), "我想从 D3 开始复习"));
    expect(lessonIdFromMessages([folded])).toBe("D8");
  });

  it("ignores the learner's own sentence without an action marker", () => {
    expect(lessonIdFromMessages([user("我想从 D3 开始复习"), assistant("好")])).toBeNull();
    expect(lessonIdFromMessages([opened("D6"), user("我想从 D3 开始复习")])).toBe("D6");
  });

  it("reads the lesson id from session titles on either side of the course name", () => {
    expect(lessonIdFromTitle("离散 D6")).toBe("D6");
    expect(lessonIdFromTitle("D6 Ch4 §4.4：惰性求值")).toBe("D6");
    expect(lessonIdFromTitle("离散 L2")).toBe("L2");
    expect(lessonIdFromTitle("第3讲 关系式")).toBe("第3讲");
    expect(lessonIdFromTitle("离散 R1-D2")).toBe("R1-D2");
    expect(lessonIdFromTitle("离散数学")).toBeNull();
    expect(lessonIdFromTitle("")).toBeNull();
  });

  it("removes the course name before guessing from the title", () => {
    expect(lessonIdFromTitle("CS 61", "CS 61")).toBeNull();
    expect(lessonIdFromTitle("高数 2", "高数 2")).toBeNull();
    expect(lessonIdFromTitle("CS 61 L2", "CS 61")).toBe("L2");
    expect(lessonIdFromTitle("高数 2 第3讲", "高数 2")).toBe("第3讲");
  });

  it("prefers the last marked message over the session title", () => {
    expect(currentSessionLessonId([opened("D8")], null, "离散 D6")).toBe("D8");
    expect(currentSessionLessonId([user("开始今天的课")], null, "离散 D6")).toBe("D6");
    expect(currentSessionLessonId([user("开始今天的课")], null, "离散数学")).toBeNull();
  });

  it("认得开场消息里写明日期的两种写法", () => {
    const oldOpen = user(withActionMarker("开始今天的 CTM，今天这节：D9（2026-12-23）。", "open"));
    const newOpen = user(withActionMarker("开始今天的 CTM，今天这节：D9（排在 2026-12-23）。", "open"));
    const oldResume = user(withActionMarker("继续 CTM，从 D9（2026-12-23） 开始。", "resume"));
    const newResume = user(withActionMarker("继续 CTM，从 D9（排在 2026-12-23） 开始。", "resume"));
    expect(lessonIdFromMessages([oldOpen])).toBe("D9");
    expect(lessonIdFromMessages([newOpen])).toBe("D9");
    expect(lessonIdFromMessages([oldResume])).toBe("D9");
    expect(lessonIdFromMessages([newResume])).toBe("D9");
  });

  it("还没发开场时从暂存的开场卡取课次，排在标题前面", () => {
    const preface = withActionMarker(studyPrompt(course, lesson("D9")), "open", course);
    expect(currentSessionLessonId([], preface, "离散 D8", "离散")).toBe("D9");
    expect(currentSessionLessonId([opened("D8")], preface, "离散 D9", "离散")).toBe("D8");
    expect(currentSessionLessonId([], null, "离散 D8", "离散")).toBe("D8");
  });

  it("接着学下一节后跟着变成后面那节", () => {
    const messages = [opened("D9"), assistant("讲完了"), ahead("D10"), assistant("D10 讲完了")];
    expect(currentSessionLessonId(messages, null, "离散 D9", "离散")).toBe("D10");
  });
});


describe("splitLessonTitle 只去掉开头的课名，后面的字一个不动（#678）", () => {
  it("短名是常用词时主题不被删字", () => {
    expect(splitLessonTitle("证明 D5 分情况证明、反证与逆否", "证明")).toEqual({ id: "D5", content: "分情况证明、反证与逆否" });
    expect(splitLessonTitle("证明 D5 直接证明、反例、证明写作", "证明")).toEqual({ id: "D5", content: "直接证明、反例、证明写作" });
    expect(lessonIdFromTitle("证明 D5 分情况证明", "证明")).toBe("D5");
  });
  it("旧名在开头也去掉", () => {
    expect(splitLessonTitle("离散 D5 分情况证明、反证与逆否", ["证明", "离散"])).toEqual({ id: "D5", content: "分情况证明、反证与逆否" });
  });
});
