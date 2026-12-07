/**
 * ask-1207 ①: the three 问法 an empty 问答 session offers, built from the
 * subject's newest concept names.
 */

import { describe, expect, it } from "vitest";
import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import { askSuggestions, glossaryTerms } from "./ask-intro.js";

function page(name: string, path: string): DomainTerm {
  return { term: name, en: null, path, page: name, kind: "page", definition: null };
}

function word(name: string, path: string): DomainTerm {
  return { term: name, en: null, path: `${path}#term`, page: "页", kind: "term", definition: null };
}

describe("glossaryTerms", () => {
  const GLOSSARY: DomainGlossary = {
    subject: "pp",
    title: "编程范式",
    summary: null,
    groups: [
      { label: "CTM D2", course: "ctm", lesson: "D2", date: "2026-11-30", terms: [page("闭包", "/a.md"), word("自由变量", "/a.md")] },
      { label: "CTM D1", course: "ctm", lesson: "D1", date: "2026-11-12", terms: [page("单赋值", "/b.md")] },
    ],
    other: [page("差异列表", "/c.md"), page("闭包", "/a.md")],
  };

  it("names the subject's pages newest group first, then the ungrouped tail", () => {
    expect(glossaryTerms(GLOSSARY)).toEqual(["闭包", "单赋值", "差异列表"]);
  });

  it("counts a page once and leaves the words out", () => {
    expect(glossaryTerms(GLOSSARY)).not.toContain("自由变量");
    expect(glossaryTerms(GLOSSARY)).toHaveLength(3);
  });
});

describe("askSuggestions", () => {
  it("asks about the first name, the difference of the next two, and the fourth", () => {
    expect(askSuggestions(["声明性", "CTM：迭代计算", "递归计算", "差异列表"])).toEqual([
      "声明性是什么意思？",
      "迭代计算和递归计算差在哪？",
      "差异列表解决了什么问题？",
    ]);
  });

  it("asks one compound name what its difference is, without a second name", () => {
    expect(
      askSuggestions(["声明性", "迭代计算与递归计算", "差异列表", "抽象机与操作语义"]),
    ).toEqual([
      "声明性是什么意思？",
      "迭代计算与递归计算有什么区别？",
      "差异列表解决了什么问题？",
    ]);
  });

  it("asks a compound second name about itself and skips compound names for the rest", () => {
    expect(
      askSuggestions([
        "多重量词与量词顺序",
        "多重量词的否定",
        "量词版推理规则与两种谬误",
        "谓词与量词",
      ]),
    ).toEqual([
      "多重量词与量词顺序是什么意思？",
      "多重量词的否定是什么意思？",
      "量词版推理规则与两种谬误解决了什么问题？",
    ]);
  });

  it("asks each name its meaning when there is no third name to compare with", () => {
    expect(askSuggestions(["声明性", "递归计算"])).toEqual([
      "声明性是什么意思？",
      "递归计算是什么意思？",
    ]);
  });

  it("is empty for a subject with no names", () => {
    expect(askSuggestions([])).toEqual([]);
  });

  it("counts a repeated name once", () => {
    expect(askSuggestions(["声明性", "声明性", "递归计算", "差异列表"])).toEqual([
      "声明性是什么意思？",
      "递归计算和差异列表差在哪？",
    ]);
  });
});
