import { describe, expect, it } from "vitest";
import { lessonSessionFile } from "./lesson-session-file.js";
import type { SessionGroup } from "./session-list.js";

function row(over: Partial<SessionGroup["rows"][number]> = {}): SessionGroup["rows"][number] {
  return {
    file: "f1",
    time: "09:00",
    kind: "course",
    slug: "math",
    tag: "离散",
    title: "D9 归纳法",
    question: null,
    count: 1,
    current: false,
    ...over,
  };
}

function groups(rows: SessionGroup["rows"]): SessionGroup[] {
  return [{ date: "2026-12-20", label: "12-20", rows }];
}

describe("lessonSessionFile", () => {
  it("按标题认课号；同一节上过两次取最近一次", () => {
    const list = groups([
      row({ file: "new", title: "D9 归纳法（续）" }),
      row({ file: "old", title: "D9 归纳法" }),
    ]);
    expect(lessonSessionFile(list, "math", "D9")).toBe("new");
    expect(lessonSessionFile(list, "math", "D8")).toBeNull();
    expect(lessonSessionFile(list, "other", "D9")).toBeNull();
  });

  it("对照表优先于标题", () => {
    const list = groups([row({ file: "mapped", title: "D8 通项" })]);
    const sessions = { math: { day: "2026-12-20", lessons: { D9: "mapped" } } };
    expect(lessonSessionFile(list, "math", "D9", sessions)).toBe("mapped");
    expect(lessonSessionFile(list, "math", "D8", sessions)).toBeNull();
  });

  it("只看这门课的课程行", () => {
    const list = groups([
      row({ file: "free", kind: "free", slug: "math", title: "D9" }),
      row({ file: "other", slug: "other", title: "D9" }),
      row({ file: "course", title: "D9 归纳法" }),
    ]);
    expect(lessonSessionFile(list, "math", "D9")).toBe("course");
  });
});


describe("lessonSessionFile 旧的课名做开头时也认课号（#678）", () => {
  it("带旧短名开头、主题里重复该词时课号不变", () => {
    const list = groups([
      row({ file: "old", tag: "离散", title: "离散 D9 分情况证明、反证与逆否" }),
    ]);
    expect(lessonSessionFile(list, "math", "D9")).toBe("old");
  });
});
