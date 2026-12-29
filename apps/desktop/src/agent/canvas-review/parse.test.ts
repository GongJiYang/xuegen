import { describe, expect, it } from "vitest";
import type { TeachCard } from "../../shared/canvas-teach.js";
import { parseFixReply } from "./parse.js";

const OLD: TeachCard = {
  n: 2,
  total: 3,
  title: "旧标题",
  covers: ["甲"],
  paragraphs: ["旧正文"],
  terms: ["词"],
};

function reply(check: string): string {
  return JSON.stringify({
    card: { n: 2, total: 3, title: "旧标题", covers: ["甲"], paragraphs: ["新正文"], check, terms: ["词"] },
    summary: "小结",
  });
}

describe("parseFixReply", () => {
  it("keeps the old question so an existing answer still fits", () => {
    const parsed = parseFixReply(reply("新题目？"), { ...OLD, check: "旧题目？" });
    expect(parsed).toMatchObject({ ok: true, card: { check: "旧题目？", paragraphs: ["新正文"] } });
  });

  it("does not add a question to a card that had none", () => {
    const parsed = parseFixReply(reply("新题目？"), OLD);
    expect(parsed.ok && parsed.card.check).toBeUndefined();
  });
});
