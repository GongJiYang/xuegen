import { describe, expect, it } from "vitest";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { articleLayout } from "./layout.js";
import { withActionMarker } from "../chat/action-marker.js";
import { strings } from "../strings.js";

function card(n: number): LessonCardView {
  return { n, title: `卡 ${n}`, covers: [], paragraphs: ["…"], terms: [] };
}

function call(n: number): ToolCallView {
  return { toolCallId: `t${n}`, toolName: "lesson_card", argsSummary: "", status: "success", card: card(n) };
}

function assistant(id: string, markdown: string, options: Partial<ChatMessage> = {}): ChatMessage {
  return { id, role: "assistant", markdown, streaming: false, toolCalls: [], ...options };
}

function cardMessage(id: string, n: number, markdown = ""): ChatMessage {
  return assistant(id, markdown, { toolCalls: [call(n)] });
}

function user(id: string, markdown: string): ChatMessage {
  return { id, role: "user", markdown, streaming: false, toolCalls: [] };
}

describe("articleLayout — 消息分拣", () => {
  it("没有卡时返回空的开场、页边问答和失败", () => {
    const messages = [
      assistant("a1", "今日要点"),
      user("u1", "随便问问"),
      assistant("a2", "失败", { errorMessage: "terminated" }),
    ];
    expect(articleLayout(messages, "下一张")).toEqual({ opening: [], notes: [], failure: null, ending: null });
  });

  it("第一张卡之前的开场和交卡那条的正文都按原文进 opening", () => {
    const messages = [
      assistant("a1", "  今日要点\n"),
      assistant("a2", "   "),
      assistant("a3", "讲课清单"),
      cardMessage("a4", 1, "卡 1 的正文"),
      assistant("a5", "后面的旁白"),
    ];
    const layout = articleLayout(messages, "下一张");
    expect(layout.opening).toEqual(["  今日要点\n", "讲课清单", "卡 1 的正文"]);
  });

  it("「下一张」和带动作标记的 user 消息都不成 note", () => {
    const messages = [
      cardMessage("a1", 1),
      user("u1", "下一张"),
      assistant("a2", "好"),
      user("u2", "开课\n⟦xuegen:open⟧"),
      assistant("a3", "收到"),
    ];
    expect(articleLayout(messages, "下一张").notes).toEqual([]);
  });

  it("一问一答成 note，没有 readAt 时兜底为最大卡减一", () => {
    const messages = [
      cardMessage("a1", 1),
      assistant("a2", "", { toolCalls: [call(2)] }),
      user("u1", "  为什么？ "),
      assistant("a3", " 因为这样。 "),
    ];
    const layout = articleLayout(messages, "下一张");
    expect(layout.notes).toEqual([
      { key: "u1", cardN: 1, question: "为什么？", answer: "因为这样。", streaming: false },
    ]);
  });

  it("回答由多条 assistant 拼起来，空正文跳过", () => {
    const messages = [
      cardMessage("a1", 1),
      user("u1", "展开讲讲"),
      assistant("a2", "第一段"),
      assistant("a3", "   "),
      assistant("a4", "第二段"),
    ];
    expect(articleLayout(messages, "下一张").notes[0]).toEqual({
      key: "u1",
      cardN: 1,
      question: "展开讲讲",
      answer: "第一段\n\n第二段",
      streaming: false,
    });
  });

  it("回答还在流时 streaming 为 true", () => {
    const messages = [
      cardMessage("a1", 1),
      user("u1", "为什么？"),
      assistant("a2", "因为", { streaming: true }),
    ];
    expect(articleLayout(messages, "下一张").notes[0]?.streaming).toBe(true);
  });

  it("问了还没有回答时 answer 为空、streaming 为 true", () => {
    const messages = [cardMessage("a1", 1), user("u1", "为什么？")];
    expect(articleLayout(messages, "下一张").notes).toEqual([
      { key: "u1", cardN: 1, question: "为什么？", answer: "", streaming: true },
    ]);
  });

  it("两问两答各挂在当时读的卡上", () => {
    const messages = [
      cardMessage("a1", 1),
      user("u1", "第一问"),
      assistant("a2", "第一答"),
      cardMessage("a3", 2),
      user("u2", "第二问"),
      assistant("a4", "第二答"),
    ];
    const readAt = new Map<string, number>([["u2", 2]]);
    expect(articleLayout(messages, "下一张", readAt).notes).toEqual([
      { key: "u1", cardN: 1, question: "第一问", answer: "第一答", streaming: false },
      { key: "u2", cardN: 2, question: "第二问", answer: "第二答", streaming: false },
    ]);
  });

  it("有 readAt 时按它，不用兜底", () => {
    const messages = [
      cardMessage("a1", 1),
      cardMessage("a2", 2),
      user("u1", "为什么？"),
      assistant("a3", "因为。"),
    ];
    const layout = articleLayout(messages, "下一张", new Map([["u1", 2]]));
    expect(layout.notes[0]?.cardN).toBe(2);
  });

  it("没有 readAt 时兜底减一", () => {
    const messages = [
      cardMessage("a1", 1),
      cardMessage("a2", 2),
      user("u1", "为什么？"),
      assistant("a3", "因为。"),
    ];
    expect(articleLayout(messages, "下一张").notes[0]?.cardN).toBe(1);
  });

  it("只有一张卡时兜底不减", () => {
    const messages = [cardMessage("a1", 1), user("u1", "为什么？")];
    expect(articleLayout(messages, "下一张").notes[0]?.cardN).toBe(1);
  });

  it("最后一条是失败的 assistant 时给出 failure", () => {
    const failed = assistant("a2", "", { errorMessage: "terminated" });
    expect(articleLayout([cardMessage("a1", 1), failed], "下一张").failure).toBe(failed);
    expect(articleLayout([cardMessage("a1", 1), assistant("a2", "好")], "下一张").failure).toBeNull();
    expect(articleLayout([cardMessage("a1", 1), user("u1", "然后呢")], "下一张").failure).toBeNull();
  });

  it("第一张卡之后最后一条 close-finish 是 ending", () => {
    const first = user("u0", "下课\n⟦xuegen:close-finish⟧");
    const second = user("u1", "下课\n⟦xuegen:close-finish⟧");
    const messages = [
      first,
      cardMessage("a1", 1),
      user("u2", "下课之前的问题"),
      second,
      assistant("a2", "好"),
    ];
    expect(articleLayout(messages, "下一张").ending).toBe(second);
  });

  it("close-finish 之后又有 undo-close 时 ending 为 null", () => {
    const messages = [
      cardMessage("a1", 1),
      user("u1", "下课\n⟦xuegen:close-finish⟧"),
      assistant("a2", "好"),
      user("u2", "撤销\n⟦xuegen:undo-close⟧"),
    ];
    expect(articleLayout(messages, "下一张").ending).toBeNull();
  });

  it("撤销下课后再次下课，ending 是新的那条", () => {
    const again = user("u3", "下课\n⟦xuegen:close-finish⟧");
    const messages = [
      cardMessage("a1", 1),
      user("u1", "下课\n⟦xuegen:close-finish⟧"),
      user("u2", "撤销\n⟦xuegen:undo-close⟧"),
      again,
    ];
    expect(articleLayout(messages, "下一张").ending).toBe(again);
  });

  it("只有第一张卡之前的 close-finish 不算 ending", () => {
    const messages = [user("u0", "下课\n⟦xuegen:close-finish⟧"), cardMessage("a1", 1)];
    expect(articleLayout(messages, "下一张").ending).toBeNull();
  });
});


describe("articleLayout — 回答确认框", () => {
  const ASK = {
    question: "这一节先补单次赋值，还是直接往下讲？",
    why: "你刚才的回答里两种赋值混在一起了。",
    options: [{ label: "先补单次赋值" }, { label: "直接往下讲" }],
  };

  function askMessage(id: string): ChatMessage {
    return assistant(id, "", {
      toolCalls: [
        {
          toolCallId: `t-${id}`,
          toolName: "ask_user",
          argsSummary: "",
          status: "success",
          ask: ASK,
        },
      ],
    });
  }

  it("收课那一段里回答确认框的用户消息不变成提问节点", () => {
    const close = user("u0", withActionMarker("下课了：D5", "close-finish", { slug: "ctm", title: "离散" }));
    const messages = [
      cardMessage("a1", 1),
      close,
      askMessage("a2"),
      user("u2", "我选：全部写入"),
      assistant("a3", "补完了"),
    ];
    expect(articleLayout(messages, "下一张").notes).toEqual([]);
  });

  it("上课中途回答确认框，学根回了文字才出节点，问题写成「问题 → 选择」并去掉「我选：」", () => {
    const messages = [
      cardMessage("a1", 1),
      askMessage("a2"),
      user("u2", "我选：先补单次赋值"),
      assistant("a3", "好，先用一个小例子讲单次赋值。"),
    ];
    expect(articleLayout(messages, "下一张").notes).toEqual([
      {
        key: "u2",
        cardN: 1,
        question: "这一节先补单次赋值，还是直接往下讲？ → 先补单次赋值",
        answer: "好，先用一个小例子讲单次赋值。",
        streaming: false,
      },
    ]);
  });

  it("回答前面带系统加的说明时节点标题只剩「问题 → 选择的」", () => {
    const messages = [
      cardMessage("a1", 1),
      askMessage("a2"),
      user("u2", `${strings.chat.refreshNote} 我选：先补单次赋值`),
      assistant("a3", "好，先用一个小例子讲单次赋值。"),
    ];
    const note = articleLayout(messages, "下一张").notes[0];
    expect(note?.question).toBe("这一节先补单次赋值，还是直接往下讲？ → 先补单次赋值");
    expect(note?.question).not.toContain(strings.chat.refreshNote);
  });

  it("上课中途回答确认框但学根还没回文字时不出节点", () => {
    const messages = [cardMessage("a1", 1), askMessage("a2"), user("u2", "我选：直接往下讲")];
    expect(articleLayout(messages, "下一张").notes).toEqual([]);
    const askedAgain = [...messages, askMessage("a3")];
    expect(articleLayout(askedAgain, "下一张").notes).toEqual([]);
  });

  it("普通提问照旧出节点", () => {
    const messages = [cardMessage("a1", 1), user("u1", "为什么？"), assistant("a2", "因为这样。")];
    expect(articleLayout(messages, "下一张").notes).toEqual([
      { key: "u1", cardN: 1, question: "为什么？", answer: "因为这样。", streaming: false },
    ]);
  });

  it("空会话和别的课次编号都不报错", () => {
    expect(articleLayout([], "下一张").notes).toEqual([]);
    const close = user("u0", withActionMarker("下课了：第 7 讲", "close-finish", { slug: "ctm", title: "离散" }));
    const messages = [
      cardMessage("a1", 1),
      close,
      askMessage("a2"),
      user("u2", "我选：全部写入"),
      assistant("a3", "第 7 讲补完了"),
    ];
    expect(articleLayout(messages, "下一张").notes).toEqual([]);
  });
});
