import { describe, expect, it } from "vitest";
import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import { answerGlossaries, answerSubjects, scopedTermIndex, type AnswerScope } from "./answer-subjects.js";
import type { TermIndex } from "./term-index.js";
import { planTerms } from "./mark-terms.js";

function term(name: string, subject: string): DomainTerm {
  return {
    term: name,
    en: null,
    path: `/wiki/${subject}/${name}.md`,
    page: name,
    kind: "term",
    definition: `${subject} 的定义：${name}`,
  };
}

function glossary(subject: string, title: string, terms: readonly string[]): DomainGlossary {
  return { subject, title, summary: null, groups: [], other: terms.map((name) => term(name, subject)) };
}

const JIA = glossary("jia", "科目甲", ["实现", "接口", "栈帧"]);
const YI = glossary("yi", "科目乙", ["实现", "谓词", "量词"]);
const BING = glossary("bing", "科目丙", []);

const SCOPE: AnswerScope = {
  glossaries: [JIA, YI, BING],
  names: { jia: ["科目甲", "课程甲"], yi: ["科目乙"], bing: ["科目丙"] },
};

function marked(scope: AnswerScope, text: string): string[] {
  const index = scopedTermIndex(null, scope, text);
  if (index === null) return [];
  const plan = planTerms([text], index);
  return [...(plan[0] ?? [])].sort();
}

function subjectOf(scope: AnswerScope, text: string, key: string): string | null {
  return scopedTermIndex(null, scope, text)?.byKey.get(key)?.subjectId ?? null;
}

describe("answerSubjects — 这条回答在讲哪几科", () => {
  it("只提一个日常词、没提任何科目名时不认科目", () => {
    const text = "JEPA 论文里的实现思路是这样的。";
    expect(answerSubjects(SCOPE, text)).toEqual([]);
    expect(marked(SCOPE, text)).toEqual([]);
  });

  it("出现科目名就算在讲这一科", () => {
    const text = "科目乙里也讲实现。";
    expect(answerSubjects(SCOPE, text)).toEqual(["yi"]);
    expect(marked(SCOPE, text)).toEqual(["实现"]);
    expect(subjectOf(SCOPE, text, "实现")).toBe("yi");
  });

  it("同一科目出现两个专属术语也算在讲这一科", () => {
    const text = "先讲谓词，再讲量词，最后才提实现；接口另说。";
    expect(answerSubjects(SCOPE, text)).toEqual(["yi"]);
    expect(marked(SCOPE, text)).toEqual(["实现", "谓词", "量词"].sort());
    expect(subjectOf(SCOPE, text, "实现")).toBe("yi");
  });

  it("两科都在讲、证据相同：同名术语不标，各自专属照标", () => {
    const text = "接口与栈帧属于一边，谓词与量词属于另一边，两边都说实现。";
    expect(answerSubjects(SCOPE, text).sort()).toEqual(["jia", "yi"]);
    expect(marked(SCOPE, text)).toEqual(["接口", "栈帧", "谓词", "量词"].sort());
    expect(scopedTermIndex(null, SCOPE, text)?.byKey.has("实现")).toBe(false);
  });

  it("两科都在讲、证据更多的一科定同名术语", () => {
    const text = "接口、栈帧都在甲，科目乙也提到了，实现照甲说。";
    expect(marked(SCOPE, text)).toEqual(["实现", "接口", "栈帧"].sort());
    expect(subjectOf(SCOPE, text, "实现")).toBe("jia");
  });

  it("只有一个科目时，一个专属术语证据不足", () => {
    const single: AnswerScope = { glossaries: [JIA], names: { jia: ["科目甲"] } };
    expect(marked(single, "这里只讲接口。")).toEqual([]);
    expect(marked(single, "接口与栈帧一起讲。")).toEqual(["接口", "栈帧"].sort());
  });

  it("科目名落在行内代码、公式或 wikilink 里不算证据", () => {
    expect(marked(SCOPE, "`科目乙` 里只讲接口。")).toEqual([]);
    expect(marked(SCOPE, "$科目乙$ 里只讲接口。")).toEqual([]);
    expect(marked(SCOPE, "$$科目乙$$ 里只讲接口。")).toEqual([]);
    expect(marked(SCOPE, "[[科目乙]] 里只讲接口。")).toEqual([]);
  });

  it("课程名命中也算这一科的证据", () => {
    const text = "课程甲只讲接口。";
    expect(answerSubjects(SCOPE, text)).toEqual(["jia"]);
    expect(marked(SCOPE, text)).toEqual(["接口"]);
  });

  it("词表为空的科目在讲也不标词", () => {
    const text = "科目丙只提实现。";
    expect(answerSubjects(SCOPE, text)).toEqual(["bing"]);
    expect(marked(SCOPE, text)).toEqual([]);
  });

  it("单科会话始终用会话自己的词表", () => {
    const session: TermIndex = scopedTermIndex(null, { glossaries: [YI], names: {} }, "谓词") as TermIndex;
    expect(scopedTermIndex(session, null, "JEPA 的实现")).toBe(session);
  });
});

describe("answerGlossaries — 同名术语按证据挑一科", () => {
  it("只留讲到的科目，未讲到的科目整份丢掉", () => {
    const chosen = answerGlossaries(SCOPE, "科目乙的实现");
    expect(chosen.map((item) => item.subject)).toEqual(["yi"]);
  });

  it("同名术语从落选科目里删掉，包括分组里的词条", () => {
    const grouped: DomainGlossary = {
      ...JIA,
      groups: [
        {
          label: "课程甲 D1 · 11-01",
          course: "jia-1",
          lesson: "D1",
          date: "2026-11-01",
          terms: [term("实现", "jia")],
        },
      ],
    };
    const chosen = answerGlossaries({ ...SCOPE, glossaries: [grouped, YI] }, "接口、栈帧、谓词、量词、实现");
    expect(chosen.map((item) => item.subject).sort()).toEqual(["jia", "yi"]);
    const jia = chosen.find((item) => item.subject === "jia");
    expect(jia?.groups[0]?.terms.map((entry) => entry.term)).toEqual([]);
    expect(scopedTermIndex(null, { ...SCOPE, glossaries: [grouped, YI] }, "接口、栈帧、谓词、量词、实现")?.byKey.has("实现")).toBe(false);
  });

  it("一个科目都没讲时不建索引", () => {
    expect(scopedTermIndex(null, SCOPE, "完全无关的一段话。")).toBeNull();
  });
});
