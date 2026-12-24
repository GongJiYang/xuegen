import { describe, expect, it } from "vitest";
import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import { emptyCanvasDoc } from "../../shared/canvas-doc.js";
import { CANVAS_LINK_SYSTEM_PROMPT, linkPrompt } from "./prompt.js";

const NOW = "2026-12-22T10:00:00.000Z";

function docOf(nodes: CanvasDocNode[]): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "C", subject: null, now: NOW });
  return { ...doc, nodes };
}

function card(id: string, title: string, section: string, text: string, at?: string, summary = "小结"): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 480,
    height: 200,
    text,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title, paragraphs: [text], terms: [] },
      summary,
      source: { material: "m1", section: "s1", title: section },
      ...(at === undefined ? {} : { at }),
    },
  };
}

function answer(id: string, text: string, at: string): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 160,
    text,
    xuegen: {
      kind: "answer",
      answer: { question: "问", title: `答${id}`, paragraphs: [text] },
      summary: "答小结",
      source: { node: "m1" },
      at,
    },
  };
}

describe("linkPrompt", () => {
  it("puts nodes without at first in file order, then sorts by at from oldest to newest", () => {
    const nodes = [
      card("new", "新卡", "新节", "NEW_TEXT", "2026-12-22T10:00:00.000Z"),
      card("old", "旧卡", "旧节", "OLD_TEXT", "2026-12-20T10:00:00.000Z"),
      card("noAt1", "无时一", "无时", "NO_AT_1", undefined),
      card("noAt2", "无时二", "无时", "NO_AT_2", undefined),
      answer("a1", "ANSWER_TEXT", "2026-12-21T10:00:00.000Z"),
    ];
    const doc = docOf(nodes);
    const prompt = linkPrompt({
      doc,
      node: nodes[0] as CanvasDocNode,
      candidates: [nodes[1] as CanvasDocNode, nodes[2] as CanvasDocNode, nodes[3] as CanvasDocNode, nodes[4] as CanvasDocNode],
    });
    expect(prompt.systemPrompt).toBe(CANVAS_LINK_SYSTEM_PROMPT);
    expect(prompt.order.map((item) => item.id)).toEqual(["noAt1", "noAt2", "old", "a1"]);
    expect(prompt.user).toContain(
      [
        "画布上前面的卡：",
        "",
        "[1] 小节「无时」",
        "NO_AT_1",
        "",
        "[2] 小节「无时」",
        "NO_AT_2",
        "",
        "[3] 小节「旧节」",
        "OLD_TEXT",
        "",
        "[4] 回答读者的提问",
        "ANSWER_TEXT",
        "",
        "----",
        "",
        "新卡：",
        "NEW_TEXT",
        "",
        "只输出一个 JSON 对象，不要代码块，不要别的字。",
      ].join("\n"),
    );
  });

  it("returns order matching the numbered prompt even when file order is reversed", () => {
    const nodes = [
      card("new", "新卡", "新节", "NEW_TEXT", "2026-12-22T10:00:00.000Z"),
      card("late", "晚卡", "晚节", "LATE_TEXT", "2026-12-21T10:00:00.000Z"),
      card("early", "早卡", "早节", "EARLY_TEXT", "2026-12-20T10:00:00.000Z"),
    ];
    const doc = docOf(nodes);
    const prompt = linkPrompt({
      doc,
      node: nodes[0] as CanvasDocNode,
      candidates: [nodes[1] as CanvasDocNode, nodes[2] as CanvasDocNode],
    });
    expect(prompt.order.map((item) => item.id)).toEqual(["early", "late"]);
    expect(prompt.user.indexOf("EARLY_TEXT")).toBeLessThan(prompt.user.indexOf("LATE_TEXT"));
  });

  it("replaces the oldest full text with title and summary until it fits", () => {
    const longOld = "甲".repeat(20000);
    const longNew = "乙".repeat(10000);
    const nodes = [
      card("new", "新卡", "新节", "NEW_TEXT", "2026-12-22T10:00:00.000Z"),
      card("old", "旧卡", "旧节", longOld, "2026-12-20T10:00:00.000Z", "旧小结"),
      card("mid", "中卡", "中节", longNew, "2026-12-21T10:00:00.000Z", "中小结"),
    ];
    const doc = docOf(nodes);
    const prompt = linkPrompt({
      doc,
      node: nodes[0] as CanvasDocNode,
      candidates: [nodes[2] as CanvasDocNode, nodes[1] as CanvasDocNode],
    });
    expect(prompt.user).toContain("《旧卡》：旧小结");
    expect(prompt.user).not.toContain(longOld);
    expect(prompt.user).toContain(longNew);
    expect(prompt.user).toContain("NEW_TEXT");
  });

  it("drops the oldest candidates when summaries still do not fit", () => {
    const nodes = [
      card("new", "新卡", "新节", "NEW_TEXT", "2026-12-22T10:00:00.000Z"),
      card("old", "旧卡", "旧节", "甲".repeat(20000), "2026-12-20T10:00:00.000Z", "旧".repeat(15000)),
      card("mid", "中卡", "中节", "乙".repeat(20000), "2026-12-21T10:00:00.000Z", "中".repeat(15000)),
    ];
    const doc = docOf(nodes);
    const prompt = linkPrompt({
      doc,
      node: nodes[0] as CanvasDocNode,
      candidates: [nodes[1] as CanvasDocNode, nodes[2] as CanvasDocNode],
    });
    expect(prompt.user).not.toContain("《旧卡》");
    expect(prompt.user).toContain("《中卡》：");
    expect(prompt.user).toContain("NEW_TEXT");
    expect(prompt.order.map((item) => item.id)).toEqual(["mid"]);
  });

  it("has the exact system prompt", () => {
    expect(CANVAS_LINK_SYSTEM_PROMPT.startsWith("读者正在一张画布上学东西")).toBe(true);
    expect(CANVAS_LINK_SYSTEM_PROMPT.endsWith('不连：{"to":null}\n')).toBe(true);
    expect(CANVAS_LINK_SYSTEM_PROMPT).toContain("不提「这张卡」「新卡」和编号");
  });
});
