import { describe, expect, it } from "vitest";
import { shelfReadingStrings as s } from "./strings.js";

describe("shelfReadingStrings.days", () => {
  it("按星期一到日排序，第一个前面加「周」，其余用「、」连", () => {
    expect(s.days("mon,fri,sat", false)).toBe("周一、五、六");
    expect(s.days("tue,thu", false)).toBe("周二、四");
    expect(s.days("sat,mon", false)).toBe("周一、六");
  });

  it("空串或 null：自己读「每天」、代读「每天一段」", () => {
    expect(s.days(null, false)).toBe("每天");
    expect(s.days(null, true)).toBe("每天一段");
    expect(s.days("", false)).toBe("每天");
  });

  it("七天全写等同没写", () => {
    expect(s.days("mon,tue,wed,thu,fri,sat,sun", false)).toBe("每天");
    expect(s.days("sun,sat,fri,thu,wed,tue,mon", true)).toBe("每天一段");
  });
});

describe("shelfReadingStrings.cardsToggle", () => {
  it("按钮文字是点了以后的状态", () => {
    expect(s.cardsToggle(false)).toBe("做卡：开");
    expect(s.cardsToggle(true)).toBe("做卡：关");
  });
});

describe("shelfReadingStrings.courseUnread", () => {
  it("没读的条数为 0 时写「都读完了」", () => {
    expect(s.courseUnread(0)).toBe("课后读都读完了");
  });
});
