import { describe, expect, it } from "vitest";
import { commandEffect } from "./run-command.js";
import { strings } from "../strings.js";
import { drawStrings } from "./draw-strings.js";
import { splitActionMarker } from "../chat/action-marker.js";

/** A prompt command's visible body and folded action. */
function promptParts(command: string): { body: string; action: string | null } {
  const effect = commandEffect(command);
  if (effect.kind !== "prompt") throw new Error(`${command} is not a prompt`);
  const marked = splitActionMarker(effect.text);
  return { body: marked.body, action: marked.action };
}

describe("commandEffect", () => {
  it("maps the removed style commands to nothing", () => {
    expect(commandEffect("/默认")).toEqual({ kind: "none" });
    expect(commandEffect("/大白话")).toEqual({ kind: "none" });
    expect(commandEffect("/细讲")).toEqual({ kind: "none" });
    expect(commandEffect("/深度")).toEqual({ kind: "none" });
  });

  it("maps the removed session and tool commands to nothing", () => {
    expect(commandEffect("/新会话")).toEqual({ kind: "none" });
    expect(commandEffect("/会话列表")).toEqual({ kind: "none" });
    expect(commandEffect("/总控")).toEqual({ kind: "none" });
    expect(commandEffect("/进度")).toEqual({ kind: "none" });
    expect(commandEffect("/阅读")).toEqual({ kind: "none" });
    expect(commandEffect("/日历")).toEqual({ kind: "none" });
    expect(commandEffect("/技能")).toEqual({ kind: "none" });
  });

  it("sends the cards draft prompt instead of only opening the window", () => {
    const parts = promptParts("/制卡");
    expect(parts.action).toBe("cards");
    expect(parts.body).toBe(strings.cards.draftPrompt);
  });

  it("sends the summary prompt in the pin board's formats", () => {
    const parts = promptParts("/总结");
    expect(parts.action).toBe("summary");
    expect(parts.body).toBe(strings.commands.summarizePrompt);
    expect(strings.commands.summarizePrompt).toContain("[!abstract]");
    expect(strings.commands.summarizePrompt).toContain("[!question]");
  });

  it("maps end-of-day to its prompt", () => {
    const parts = promptParts("/收课");
    expect(parts.action).toBe("close");
    expect(parts.body).toBe(strings.commands.endTodayPrompt);
  });

  it("does not run /收课 in a canvas cards session while keeping /制卡 and /总结", () => {
    expect(commandEffect("/收课", true)).toEqual({ kind: "none" });
    expect(commandEffect("/制卡", true).kind).toBe("prompt");
    expect(commandEffect("/总结", true).kind).toBe("prompt");
  });

  it("maps each /画图 type to the diagram skill prompt behind a 画图 marker", () => {
    for (const type of ["流程图", "对比图", "时序图", "思维导图", "概念关系图"]) {
      const parts = promptParts(`/画图 ${type}`);
      expect(parts.action).toBe("draw");
      expect(parts.body).toBe(`/skill:diagram 按 diagram 技能「/画图 选类型」画一张${type}，内容用刚才讲的。`);
      const effect = commandEffect(`/画图 ${type}`);
      if (effect.kind !== "prompt") throw new Error("not a prompt");
      expect(effect.text.endsWith(`\n⟦xuegen:draw||${type}⟧`)).toBe(true);
      expect(splitActionMarker(effect.text).courseTitle).toBe(type);
    }
  });

  it("maps /总结成文 to the article skill prompt behind an article marker", () => {
    const parts = promptParts("/总结成文");
    expect(parts.action).toBe("article");
    expect(parts.body).toBe(drawStrings.articlePrompt);
    const effect = commandEffect("/总结成文");
    if (effect.kind !== "prompt") throw new Error("not a prompt");
    expect(effect.text.endsWith("\n⟦xuegen:article⟧")).toBe(true);
    expect(drawStrings.articlePrompt).toBe(
      "/skill:article /总结成文：把这次会话学的写成一篇文章，按 article 技能「写成文章」存进库。",
    );
  });

  it("inserts skill commands and ignores the rest", () => {
    expect(commandEffect("/skill:diagram")).toEqual({ kind: "insert", text: "/skill:diagram " });
    expect(commandEffect("/unknown")).toEqual({ kind: "none" });
  });
});
