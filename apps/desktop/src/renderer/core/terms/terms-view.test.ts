import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import type { PinBoard } from "../chat/pin-board.js";
import { termStrings } from "./strings.js";
import { buildTermIndex } from "./term-index.js";
import { termsTabView } from "./terms-view.js";
import type { AnswerScope } from "./answer-subjects.js";

function term(name: string): DomainTerm {
  return {
    term: name,
    en: null,
    path: `/wiki/${name}.md`,
    page: name,
    kind: "page",
    definition: `${name}的定义`,
  };
}

const INDEX = buildTermIndex([
  {
    subject: "test",
    title: "测试",
    summary: null,
    groups: [],
    other: [term("闭包"), term("单赋值存储"), term("静态作用域")],
  } satisfies DomainGlossary,
]);

function assistant(markdown: string): ChatMessage {
  return { id: "a1", role: "assistant", markdown, streaming: false, toolCalls: [] };
}

const PIN: PinBoard = {
  defs: {
    title: "今日要点",
    messageId: "a1",
    items: [
      { term: "闭包（closure）", body: "闭包捕捉环境。" },
      { term: "λ 演算", body: "函数式的根。" },
    ],
  },
  questions: null,
};

describe("termsTabView", () => {
  it("lists fresh words and used library terms, excluding fresh names from used", () => {
    const view = termsTabView(
      [assistant("先讲闭包，再讲单赋值存储，最后静态作用域。")],
      INDEX,
      PIN,
    );
    expect(view.fresh).toEqual([
      { term: "闭包", en: "closure", definition: "闭包捕捉环境。" },
      { term: "λ 演算", en: null, definition: "函数式的根。" },
    ]);
    expect(view.used.map((info) => info.term)).toEqual(["单赋值存储", "静态作用域"]);
    expect(view.label).toBe("术语 4");
    expect(view.empty).toBeNull();
  });

  it("orders used terms by first appearance across answers", () => {
    const view = termsTabView(
      [
        { id: "a1", role: "assistant", markdown: "静态作用域。", streaming: false, toolCalls: [] },
        { id: "a2", role: "assistant", markdown: "闭包和单赋值存储。", streaming: false, toolCalls: [] },
      ],
      INDEX,
      null,
    );
    expect(view.used.map((info) => info.term)).toEqual(["静态作用域", "闭包", "单赋值存储"]);
  });

  it("shows the empty copy when there is nothing fresh or used", () => {
    const view = termsTabView([], INDEX, null);
    expect(view.fresh).toEqual([]);
    expect(view.used).toEqual([]);
    expect(view.empty).toBe(termStrings.empty);
    expect(view.label).toBe("术语 0");
  });
});

describe("termsTabView — 总控按每条回答挑科目", () => {
  function glossaryOf(subject: string, title: string, terms: string[]): DomainGlossary {
    return {
      subject,
      title,
      summary: null,
      groups: [],
      other: terms.map((name) => ({ ...term(name), path: `/wiki/${subject}/${name}.md`, page: name })),
    };
  }

  const SCOPE: AnswerScope = {
    glossaries: [glossaryOf("jia", "科目甲", ["实现", "接口"]), glossaryOf("yi", "科目乙", ["实现", "谓词"])],
    names: { jia: ["科目甲"], yi: ["科目乙"] },
  };

  it("只列被标出来的术语，未讲到的科目不进页签", () => {
    const view = termsTabView(
      [
        assistant("JEPA 论文里的实现思路。"),
        assistant("科目乙里讲谓词，也讲实现。"),
      ],
      null,
      null,
      SCOPE,
    );
    expect(view.used.map((info) => info.term)).toEqual(["谓词", "实现"]);
    expect(view.used.every((info) => info.subjectId === "yi")).toBe(true);
  });
});
