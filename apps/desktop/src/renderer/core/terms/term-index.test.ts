import { describe, expect, it } from "vitest";
import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import { buildTermIndex } from "./term-index.js";

function term(partial: Partial<DomainTerm>): DomainTerm {
  return {
    term: "闭包",
    en: null,
    path: "/wiki/closure.md",
    page: "闭包与静态作用域",
    kind: "term",
    definition: null,
    ...partial,
  };
}

function glossary(
  subject: string,
  title: string,
  groups: DomainGlossary["groups"],
  other: DomainGlossary["other"] = [],
): DomainGlossary {
  return { subject, title, summary: null, groups, other };
}

describe("buildTermIndex — 合并与信息", () => {
  it("merges two subjects and keeps each entry's subject, lesson, and date", () => {
    const page = term({
      term: "闭包与静态作用域",
      en: "closure",
      kind: "page",
      definition: "页定义",
    });
    const closure = term({ definition: "闭包定义" });
    const store = term({
      term: "单赋值存储",
      en: "single-assignment store",
      kind: "page",
      path: "/wiki/store.md",
      page: "单赋值存储",
      definition: "只赋值一次",
    });
    const index = buildTermIndex([
      glossary("paradigm", "编程范式", [
        {
          label: "CTM D2 · 11-14",
          course: "ctm",
          lesson: "D2",
          date: "2026-11-14",
          terms: [page, closure],
        },
      ]),
      glossary("pl", "程序语言", [], [store]),
    ]);

    expect(index.byKey.get("闭包")?.subjectId).toBe("paradigm");
    expect(index.byKey.get("闭包")?.subjectTitle).toBe("编程范式");
    expect(index.byKey.get("闭包")?.lesson).toBe("CTM D2 · 11-14");
    expect(index.byKey.get("闭包")?.date).toBe("2026-11-14");
    expect(index.byKey.get("单赋值存储")?.subjectId).toBe("pl");
    expect(index.byKey.get("单赋值存储")?.lesson).toBeNull();
    expect(index.byKey.get("单赋值存储")?.date).toBeNull();
  });

  it("skips keys shorter than two characters", () => {
    const index = buildTermIndex([
      glossary("paradigm", "编程范式", [], [
        term({ term: "的", kind: "term" }),
        term({ term: "", kind: "term" }),
        term({ term: "闭包", kind: "term" }),
      ]),
    ]);
    expect(index.keys).toEqual(["闭包"]);
    expect(index.byKey.has("的")).toBe(false);
  });
});

describe("buildTermIndex — 重复与定义回填", () => {
  it("keeps the first occurrence and backfills a missing definition from a later one", () => {
    const index = buildTermIndex([
      glossary("a", "甲", [], [term({ definition: null })]),
      glossary("b", "乙", [], [term({ definition: "后来的定义" })]),
    ]);
    const info = index.byKey.get("闭包");
    expect(info?.subjectId).toBe("a");
    expect(info?.subjectTitle).toBe("甲");
    expect(info?.definition).toBe("后来的定义");
  });

  it("fills a kind:'term' without a definition from the same page's page entry", () => {
    const index = buildTermIndex([
      glossary("paradigm", "编程范式", [], [
        term({ term: "闭包与静态作用域", kind: "page", definition: "页定义" }),
        term({ term: "闭包", kind: "term", definition: null }),
      ]),
    ]);
    expect(index.byKey.get("闭包")?.definition).toBe("页定义");
  });

  it("does not overwrite a definition that is already present", () => {
    const index = buildTermIndex([
      glossary("a", "甲", [], [term({ definition: "第一个定义" })]),
      glossary("b", "乙", [], [term({ definition: "第二个定义" })]),
    ]);
    expect(index.byKey.get("闭包")?.definition).toBe("第一个定义");
  });
});

describe("buildTermIndex — 排序", () => {
  it("orders keys longest first and equal lengths lexicographically", () => {
    const index = buildTermIndex([
      glossary("paradigm", "编程范式", [], [
        term({ term: "闭包" }),
        term({ term: "存储" }),
        term({ term: "肯定前件式" }),
        term({ term: "全称肯定前件式" }),
      ]),
    ]);
    expect(index.keys).toEqual(["全称肯定前件式", "肯定前件式", "闭包", "存储"]);
  });
});
