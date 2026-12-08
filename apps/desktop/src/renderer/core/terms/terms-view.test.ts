import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import type { PinBoard } from "../chat/pin-board.js";
import { termStrings } from "./strings.js";
import { buildTermIndex } from "./term-index.js";
import { termsTabView } from "./terms-view.js";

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
