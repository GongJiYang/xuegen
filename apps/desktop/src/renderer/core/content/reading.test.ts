import { describe, expect, it } from "vitest";
import { parseReading } from "./reading.js";

const WEB = {
  title: "Why Modus Ponens Is Not Enough",
  url: "https://plato.stanford.edu/entries/logic-classical/",
  site: "plato.stanford.edu",
  length: "约 25 分钟",
  why: "哲学百科里讲推理规则的经典条目。",
  kind: "web",
};

const ARXIV = {
  title: "Teaching Proofs with Natural Deduction",
  url: "https://arxiv.org/abs/2103.04512",
  site: "arXiv 2103.04512",
  length: "12 页",
  why: "从课堂角度讲前件式和反证法的关系。",
  kind: "arxiv",
};

function block(items: unknown[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    topic: "全称肯定前件式",
    searched: "网页搜索 3 次 · arXiv 1 次",
    items,
    ...extra,
  });
}

describe("parseReading", () => {
  it("reads a legal block", () => {
    expect(parseReading(block([WEB, ARXIV]))).toEqual({
      kind: "reading",
      topic: "全称肯定前件式",
      searched: "网页搜索 3 次 · arXiv 1 次",
      items: [WEB, ARXIV],
    });
  });

  it("drops an item missing a field and keeps the rest", () => {
    const noWhy = { title: WEB.title, url: WEB.url, site: WEB.site, length: WEB.length, kind: WEB.kind };
    const node = parseReading(block([noWhy, ARXIV]));
    expect(node).toMatchObject({ kind: "reading", items: [ARXIV] });
  });

  it("drops an item whose url is not https", () => {
    const node = parseReading(block([{ ...WEB, url: "http://plato.stanford.edu/" }, ARXIV]));
    expect(node).toMatchObject({ kind: "reading", items: [ARXIV] });
  });

  it("drops an item whose kind is neither web nor arxiv", () => {
    const node = parseReading(block([{ ...WEB, kind: "video" }, ARXIV]));
    expect(node).toMatchObject({ kind: "reading", items: [ARXIV] });
  });

  it("returns an error carrying the original code for broken JSON", () => {
    expect(parseReading("{oops")).toEqual({ kind: "reading", error: "{oops" });
  });

  it("returns an error when topic, searched, or items are missing", () => {
    expect(parseReading(JSON.stringify({ searched: "x", items: [] }))).toMatchObject({
      kind: "reading",
      error: expect.any(String),
    });
    expect(parseReading(JSON.stringify({ topic: "x", items: [] }))).toMatchObject({
      kind: "reading",
      error: expect.any(String),
    });
    expect(parseReading(JSON.stringify({ topic: "x", searched: "y" }))).toMatchObject({
      kind: "reading",
      error: expect.any(String),
    });
  });
});
