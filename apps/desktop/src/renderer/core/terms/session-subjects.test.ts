import { describe, expect, it } from "vitest";
import { sessionSubjectIds, type SessionSubjectsInput } from "./session-subjects.js";

const DOMAINS = [
  { id: "discrete", title: "离散数学", courses: ["epp"] },
  { id: "prog", title: "编程语言与编程范式", courses: [] },
];

const SUBJECTS = [
  { id: "discrete", pages: 12 },
  { id: "prog", pages: 0 },
];

const BASE: SessionSubjectsInput = {
  domain: null,
  book: null,
  course: null,
  control: false,
  domains: DOMAINS,
  bookSubjects: { epp: "discrete" },
  subjects: SUBJECTS,
};

describe("sessionSubjectIds", () => {
  it("问这门课的领域会话只认它自己的科目", () => {
    expect(sessionSubjectIds({ ...BASE, domain: "prog" })).toEqual(["prog"]);
  });

  it("书的会话认这本书所属的科目", () => {
    expect(sessionSubjectIds({ ...BASE, book: "epp" })).toEqual(["discrete"]);
  });

  it("课程会话按 slug 找到科目", () => {
    expect(sessionSubjectIds({ ...BASE, course: { slug: "epp", name: "离散数学" } })).toEqual(["discrete"]);
  });

  it("总控认所有有概念页的科目", () => {
    expect(sessionSubjectIds({ ...BASE, control: true })).toEqual(["discrete"]);
  });

  it("都认不出时返回空", () => {
    expect(sessionSubjectIds({ ...BASE, course: { slug: "unknown", name: "未知课" }, domains: null })).toEqual([]);
  });
});
