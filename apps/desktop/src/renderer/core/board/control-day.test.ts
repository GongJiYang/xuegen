import { describe, expect, it } from "vitest";
import { handoffText, isStaleControl, sessionStudyDay, studyDay } from "./control-day.js";

const EAST = -480;

describe("sessionStudyDay", () => {
  it("把 UTC 文件名换成东八区学习日，凌晨 4 点前算前一天", () => {
    expect(sessionStudyDay("2026-12-04T19-30-00-000Z_x.jsonl", EAST)).toBe("2026-12-04");
    expect(sessionStudyDay("2026-12-04T21-00-00-000Z_x.jsonl", EAST)).toBe("2026-12-05");
  });

  it("认不出的文件名返回 null", () => {
    expect(sessionStudyDay("chat.jsonl", EAST)).toBeNull();
    expect(sessionStudyDay("2026-12-04_x.jsonl", EAST)).toBeNull();
  });
});

describe("studyDay", () => {
  it("凌晨 4 点前仍是前一天", () => {
    expect(studyDay(Date.UTC(2026, 11, 4, 19, 30), EAST)).toBe("2026-12-04");
    expect(studyDay(Date.UTC(2026, 11, 4, 21, 0), EAST)).toBe("2026-12-05");
  });
});

describe("isStaleControl", () => {
  const now = Date.UTC(2026, 11, 5, 7, 0);

  it("同一学习日不算过期", () => {
    expect(isStaleControl("2026-12-05T03-00-00-000Z_x.jsonl", now, EAST)).toBe(false);
  });

  it("前一天算过期", () => {
    expect(isStaleControl("2026-12-03T19-30-00-000Z_x.jsonl", now, EAST)).toBe(true);
  });

  it("null 不算过期", () => {
    expect(isStaleControl(null, now, EAST)).toBe(false);
  });
});

describe("handoffText", () => {
  it("三段齐全", () => {
    expect(
      handoffText({ changes: ["改了计划"], owed: ["离散 D5"], prefs: ["数学：先例子"] }),
    ).toBe(
      "昨天到现在改了什么：\n- 改了计划\n\n还欠着：\n- 离散 D5\n\n你说过的偏好：\n- 数学：先例子",
    );
  });

  it("空段不写", () => {
    expect(handoffText({ changes: [], owed: ["离散 D5"], prefs: [] })).toBe("还欠着：\n- 离散 D5");
  });

  it("全空返回 null", () => {
    expect(handoffText({ changes: [], owed: [], prefs: [] })).toBeNull();
  });

  it("超过 600 字截断并加省略号", () => {
    const text = handoffText({ changes: ["改".repeat(700)], owed: [], prefs: [] });
    expect(text).not.toBeNull();
    expect(text?.length).toBe(600);
    expect(text?.endsWith("…")).toBe(true);
  });
});
