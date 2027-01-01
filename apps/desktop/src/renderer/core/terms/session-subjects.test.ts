import { describe, expect, it } from "vitest";
import { sessionSubjectIds, subjectNames, type SessionSubjectsInput } from "./session-subjects.js";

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


describe("subjectNames", () => {
  it("收科目标题、课程名（没有名字时用 slug）、书的标题与短名", () => {
    expect(
      subjectNames({
        domains: [
          { id: "discrete", title: "离散数学", courses: ["epp", "logic"] },
          { id: "prog", title: "编程语言与编程范式" },
        ],
        courseTitles: { epp: "离散数学精讲" },
        books: [
          { subject: "discrete", title: "具体数学", short: "具体" },
          { subject: null, title: "无科目的书", short: "无科" },
        ],
      }),
    ).toEqual({
      discrete: ["离散数学", "离散数学精讲", "logic", "具体数学", "具体"],
      prog: ["编程语言与编程范式"],
    });
  });

  it("没有科目来源时给空表", () => {
    expect(subjectNames({ domains: null, courseTitles: {}, books: null })).toEqual({});
  });

  it("同一科目重复的名字只留一次", () => {
    expect(
      subjectNames({
        domains: [{ id: "x", title: "同科", courses: [] }],
        courseTitles: {},
        books: [{ subject: "x", title: "同科", short: "同科" }],
      }),
    ).toEqual({ x: ["同科"] });
  });
});


describe("科目改名后的旧名兜底（#678）", () => {
  it("科目没链课程时，用 former 里的旧名也能认到这一科", () => {
    const domains = [
      { id: "discrete", title: "证明", former: ["离散", "离散数学"] },
      { id: "other", title: "别的科", former: [] },
    ];
    expect(sessionSubjectIds({ ...BASE, domains, course: { slug: "unknown", name: "离散数学" } })).toEqual(["discrete"]);
  });
  it("别的科目现在就叫这个名字时算别的科目", () => {
    const domains = [
      { id: "discrete", title: "证明", former: ["离散"] },
      { id: "other", title: "离散", former: [] },
    ];
    expect(sessionSubjectIds({ ...BASE, domains, course: { slug: "unknown", name: "离散" } })).toEqual(["other"]);
    expect(subjectNames({ domains, courseTitles: {}, books: null })).toEqual({ discrete: ["证明"], other: ["离散"] });
  });
  it("没被别的科目占用的旧名仍算这一科的名，两个科目都记的旧名不猜", () => {
    const domains = [
      { id: "a", title: "证明", former: ["离散"] },
      { id: "b", title: "几何", former: ["离散", "线性代数"] },
    ];
    expect(subjectNames({ domains, courseTitles: {}, books: null })).toEqual({
      a: ["证明"],
      b: ["几何", "线性代数"],
    });
  });
});
