import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import { lessonIdFromMessages, lessonIdFromTitle, sessionLessonId } from "./session-lesson.js";

function user(markdown: string): ChatMessage {
  return { id: "u1", role: "user", markdown, streaming: false, toolCalls: [] };
}

describe("sessionLessonId", () => {
  it("reads the lesson from 今天这节 and 从 … 开始 opening messages", () => {
    expect(lessonIdFromMessages([user("开始今天的 CTM，今天这节：D8（2026-12-15）。")])).toBe("D8");
    expect(lessonIdFromMessages([user("继续 CTM，从 D6（2026-12-10） 开始。")])).toBe("D6");
    expect(lessonIdFromMessages([user("继续 CTM，从 D6 开始")])).toBe("D6");
    expect(lessonIdFromMessages([user("继续 CTM，从下次起点开始")])).toBeNull();
  });

  it("recognizes ids beyond Dn: L2, 第3讲, R1-D2", () => {
    expect(lessonIdFromMessages([user("开始今天的 CTM，今天这节：L2（2026-12-15）。")])).toBe("L2");
    expect(lessonIdFromMessages([user("开始今天的 CTM，今天这节：第3讲（2026-12-15）。")])).toBe("第3讲");
    expect(lessonIdFromMessages([user("继续 CTM，从 R1-D2 开始")])).toBe("R1-D2");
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

  it("prefers the opening message over the session title", () => {
    expect(sessionLessonId([user("今天这节：D8（2026-12-15）")], "离散 D6")).toBe("D8");
    expect(sessionLessonId([user("开始今天的课")], "离散 D6")).toBe("D6");
    expect(sessionLessonId([user("开始今天的课")], "离散数学")).toBeNull();
  });
});
