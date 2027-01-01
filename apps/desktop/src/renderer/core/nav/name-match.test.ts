import { describe, expect, it } from "vitest";
import { courseByTextName, subjectForCourse } from "./name-match.js";

describe("旧名和短名要完全相等才算", () => {
  const subjects = [{ id: "sys", title: "系统编程", short: "系统", courses: ["c-language"], former: ["C", "C 与系统编程"] }];

  it("开头碰巧一样的课程不归到这一科", () => {
    for (const name of ["CTM", "Compilers", "C 语言", "系统设计"]) {
      expect(subjectForCourse("other", name, { domains: subjects })).toBeNull();
    }
  });

  it("完全相等的照样认得", () => {
    for (const name of ["C", "C 与系统编程", "系统", "系统编程"]) {
      expect(subjectForCourse("other", name, { domains: subjects })?.id).toBe("sys");
      expect(courseByTextName(name, { subjects })).toBe("c-language");
    }
  });
});
