/**
 * AskSlot 的接线（ask-1207 ①）：从会话、词表和消息算出 AskIntro 的 props——
 * 范围一行的知识点数、空会话的三个问法、点了问法走 `domainSession.send`。
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import type { ChatMessage } from "@shared/protocol.js";
import type { AskIntroProps } from "../domain/ask-intro.js";
import { askStrings } from "../domain/ask-strings.js";
import type { SkinModule } from "../../skins/contract.js";
import type { DomainState } from "./use-domain.js";
import type { DomainSession } from "./use-domain-session.js";
import { AskSlot } from "./ask-slot.js";

afterEach(cleanup);

function page(name: string, path: string): DomainTerm {
  return { term: name, en: null, path, page: name, kind: "page", definition: null };
}

function word(name: string, path: string): DomainTerm {
  return { term: name, en: null, path: `${path}#term`, page: "页", kind: "term", definition: null };
}

const CLOSURE = page("CTM：闭包与静态作用域", "/v/wiki/knowledge/concepts/pp/100.md");
const STORE = page("单赋值存储", "/v/wiki/knowledge/concepts/pp/050.md");
const TAIL = page("差异列表", "/v/wiki/knowledge/concepts/pp/010.md");
const LOOSE = page("声明性", "/v/wiki/knowledge/concepts/pp/001.md");

const GLOSSARY: DomainGlossary = {
  subject: "pp",
  title: "编程范式",
  summary: null,
  groups: [
    { label: "CTM D2", course: "ctm", lesson: "D2", date: "2026-11-30", terms: [CLOSURE, word("闭包", CLOSURE.path)] },
    { label: "CTM D1", course: "ctm", lesson: "D1", date: "2026-11-12", terms: [STORE] },
  ],
  other: [TAIL, LOOSE, word("自由标识符", CLOSURE.path)],
};

function domain(glossary: DomainGlossary | null | "failed"): DomainState {
  return {
    glossary,
    query: "",
    setQuery: vi.fn(),
    sections: [],
    total: 0,
    page: null,
    openPage: vi.fn(),
    closePage: vi.fn(),
    step: vi.fn(),
  };
}

function session(): DomainSession {
  return { current: { subject: "pp", title: "编程范式" }, subjects: null, open: vi.fn(), send: vi.fn() };
}

function userMessage(): ChatMessage {
  return { id: "m1", role: "user", markdown: "闭包是什么", streaming: false, toolCalls: [] };
}

/** A skin whose AskIntro slot only records what it was handed. */
function skin(captured: { props: AskIntroProps | null }, withSlot = true): SkinModule {
  return {
    slots: withSlot
      ? {
          AskIntro: (props: AskIntroProps) => {
            captured.props = props;
            return null;
          },
        }
      : {},
  } as unknown as SkinModule;
}

describe("AskSlot", () => {
  it("counts the subject's pages, newest first, and asks three 问法 while nothing is asked", () => {
    const captured: { props: AskIntroProps | null } = { props: null };
    const domainSession = session();
    render(
      <AskSlot skin={skin(captured)} domainSession={domainSession} domain={domain(GLOSSARY)} messages={[]} />,
    );

    expect(captured.props?.title).toBe("编程范式");
    expect(captured.props?.scope).toBe(askStrings.scope(4));
    expect(captured.props?.empty).toBe(true);
    expect(captured.props?.suggestions).toEqual([
      "闭包与静态作用域是什么意思？",
      "单赋值存储和差异列表差在哪？",
      "声明性解决了什么问题？",
    ]);
    expect(captured.props?.onAsk).toBe(domainSession.send);
    expect(typeof captured.props?.onOpenConcepts).toBe("function");
  });

  it("offers no 问法 once the session has messages", () => {
    const captured: { props: AskIntroProps | null } = { props: null };
    render(
      <AskSlot
        skin={skin(captured)}
        domainSession={session()}
        domain={domain(GLOSSARY)}
        messages={[userMessage()]}
      />,
    );
    expect(captured.props?.empty).toBe(false);
    expect(captured.props?.suggestions).toEqual([]);
    expect(captured.props?.scope).toBe(askStrings.scope(4));
  });

  it("shows only the pill while the glossary is reading or failed", () => {
    for (const glossary of [null, "failed"] as const) {
      const captured: { props: AskIntroProps | null } = { props: null };
      render(
        <AskSlot skin={skin(captured)} domainSession={session()} domain={domain(glossary)} messages={[]} />,
      );
      expect(captured.props?.scope).toBeNull();
      expect(captured.props?.suggestions).toEqual([]);
    }
  });

  it("draws nothing for a skin without the slot", () => {
    const captured: { props: AskIntroProps | null } = { props: null };
    const { container } = render(
      <AskSlot skin={skin(captured, false)} domainSession={session()} domain={domain(GLOSSARY)} messages={[]} />,
    );
    expect(container.textContent).toBe("");
    expect(captured.props).toBeNull();
  });
});
