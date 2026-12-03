import { describe, expect, it } from "vitest";
import type { PaperPriority } from "@shared/shelf-reading.js";
import { splitActionMarker } from "../chat/action-marker.js";
import {
  addPaperPrompt,
  digestTodayPrompt,
  findPapersPrompt,
  PAPER_PRIORITY_WORDS,
  proxyPaperPrompt,
  selfPaperPrompt,
} from "./prompts.js";

const PAPER = { slug: "attention", title: "Attention Is All You Need" };

describe("读书重设计发给总控的话", () => {
  it("论文代读：带 slug 与标题、ask 标记，让学根写五栏要点", () => {
    const marked = splitActionMarker(proxyPaperPrompt(PAPER));
    expect(marked.action).toBe("ask");
    expect(marked.slug).toBe("attention");
    expect(marked.courseTitle).toBe("Attention Is All You Need");
    expect(marked.body).toContain("/skill:reading");
    expect(marked.body).toContain("Attention Is All You Need");
    expect(marked.body).toContain("attention");
    expect(marked.body).toContain("论文 · 代读");
    expect(marked.body).toContain("papers done --mode proxy");
  });

  it("论文自己读：开陪读，读完再写要点并请核对", () => {
    const marked = splitActionMarker(selfPaperPrompt(PAPER));
    expect(marked.action).toBe("ask");
    expect(marked.slug).toBe("attention");
    expect(marked.courseTitle).toBe("Attention Is All You Need");
    expect(marked.body).toContain("/skill:reading");
    expect(marked.body).toContain("Attention Is All You Need");
    expect(marked.body).toContain("attention");
    expect(marked.body).toContain("papers done --mode self");
    expect(marked.body).toContain("请我核对");
  });

  it("代读书写今天的要点：带书房 slug 与书名、ask 标记", () => {
    const marked = splitActionMarker(digestTodayPrompt({ slug: "epp", short: "Epp" }));
    expect(marked.action).toBe("ask");
    expect(marked.slug).toBe("epp");
    expect(marked.courseTitle).toBe("Epp");
    expect(marked.body).toContain("/skill:reading");
    expect(marked.body).toContain("写今天的要点");
    expect(marked.body).toContain("Epp");
    expect(marked.body).toContain("epp");
  });

  it("加论文：优先级高 / 中 / 低与做卡开 / 关都写进话里", () => {
    for (const [priority, word] of Object.entries(PAPER_PRIORITY_WORDS) as [PaperPriority, string][]) {
      for (const cards of ["on", "off"] as const) {
        const marked = splitActionMarker(
          addPaperPrompt({ link: "https://arxiv.org/abs/1706.03762", priority, cards }),
        );
        expect(marked.action).toBe("ask");
        expect(marked.body).toContain("/skill:reading");
        expect(marked.body).toContain("https://arxiv.org/abs/1706.03762");
        expect(marked.body).toContain(`优先级 ${word}`);
        expect(marked.body).toContain(`做卡 ${cards === "on" ? "开" : "关"}`);
        expect(marked.body).toContain("只收进来，不读");
      }
    }
  });

  it("找论文：有方向就搜，空方向先问用户", () => {
    const withTopic = splitActionMarker(findPapersPrompt("transformer"));
    expect(withTopic.action).toBe("ask");
    expect(withTopic.body).toContain("/skill:reading");
    expect(withTopic.body).toContain("transformer");
    expect(withTopic.body).toContain("arXiv");

    const empty = splitActionMarker(findPapersPrompt("   "));
    expect(empty.action).toBe("ask");
    expect(empty.body).toContain("/skill:reading");
    expect(empty.body).toContain("先问我想找什么方向");
    expect(empty.body).not.toContain("arXiv");
  });
});
