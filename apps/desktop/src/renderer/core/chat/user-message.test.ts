import { describe, expect, it } from "vitest";
import { domainAskMessage } from "../board/domain.js";
import { bookStrings } from "../shelf-book/strings.js";
import { strings } from "../strings.js";
import { withActionMarker } from "./action-marker.js";
import { composeOutgoing } from "./compose-outgoing.js";
import { learnerWords, readUserMessage } from "./user-message.js";

const OPEN = withActionMarker("开始今天的课", "open", { slug: "epp", title: "离散数学" });

function skillBlock(name: string, rest: string): string {
  const block = `<skill name="${name}" location="/skills/${name}/SKILL.md">\n技能正文\n</skill>`;
  return rest === "" ? block : `${block}\n\n${rest}`;
}

describe("readUserMessage", () => {
  it("拆出开头的风格标签，正文保持原样", () => {
    expect(readUserMessage("[风格：细讲] 为什么？")).toEqual({
      styleTag: "细讲",
      preface: null,
      action: null,
      slug: null,
      courseTitle: null,
      body: "为什么？",
    });
  });

  it("去掉提示词后再认动作标记", () => {
    const markdown = composeOutgoing(
      withActionMarker("总结今天的内容", "summary"),
      strings.chat.controlRefreshNote,
      null,
    );
    expect(readUserMessage(markdown)).toEqual({
      styleTag: null,
      preface: null,
      action: "summary",
      slug: null,
      courseTitle: null,
      body: "总结今天的内容",
    });
  });

  it("有前言时动作、课名和正文都取自前言后面那段", () => {
    const markdown = composeOutgoing(
      withActionMarker("总结", "summary", { slug: "algorithms", title: "算法" }),
      strings.chat.refreshNote,
      OPEN,
    );
    expect(readUserMessage(markdown)).toEqual({
      styleTag: null,
      preface: OPEN,
      action: "summary",
      slug: "algorithms",
      courseTitle: "算法",
      body: "总结",
    });
  });

  it("领域和书的问题带着科目、书名和用户原话", () => {
    const domain = readUserMessage(domainAskMessage("ctm", "计算思维", "闭包是什么"));
    expect(domain).toMatchObject({ action: "domain", slug: "ctm", courseTitle: "计算思维" });
    expect(domain.body.endsWith("闭包是什么")).toBe(true);
    const question = "这本书第 1 节讲什么？";
    const book = readUserMessage(
      withActionMarker(`${bookStrings.ask("算法", "algorithms")}${question}`, "book", {
        slug: "algorithms",
        title: "算法",
      }),
    );
    expect(book).toMatchObject({ action: "book", slug: "algorithms", courseTitle: "算法" });
    expect(book.body.endsWith(question)).toBe(true);
  });

  it("空字符串不报错，字段都是空的", () => {
    expect(readUserMessage("")).toEqual({
      styleTag: null,
      preface: null,
      action: null,
      slug: null,
      courseTitle: null,
      body: "",
    });
  });
});

describe("learnerWords", () => {
  it("带动作标记的消息不算用户的话", () => {
    expect(learnerWords(withActionMarker("开始今天的课", "open", { slug: "epp", title: "离散" }))).toBe("");
    expect(learnerWords(domainAskMessage("ctm", "计算思维", "闭包是什么"))).toBe("");
  });

  it("普通提问去掉首尾空白", () => {
    expect(learnerWords(composeOutgoing("  为什么？  ", strings.chat.refreshNote, null))).toBe("为什么？");
  });

  it("有前言时只留前言后面的提问", () => {
    expect(learnerWords(composeOutgoing("下一张", null, OPEN))).toBe("下一张");
  });

  it("去掉开头的 /skill 命令，技能展开的整块只留后面的提问", () => {
    expect(learnerWords("/skill:reading 陪读这一章")).toBe("陪读这一章");
    expect(learnerWords(composeOutgoing("/skill:reading 陪读这一章", strings.chat.controlRefreshNote, null))).toBe(
      "陪读这一章",
    );
    expect(learnerWords(skillBlock("reading", "为什么？"))).toBe("为什么？");
  });

  it("只有技能命令或空消息时没有用户的话", () => {
    expect(learnerWords("/skill:reading")).toBe("");
    expect(learnerWords(skillBlock("reading", ""))).toBe("");
    expect(learnerWords("")).toBe("");
  });
});
