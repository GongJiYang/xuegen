import { describe, expect, it } from "vitest";
import type { SessionRole } from "@shared/protocol.js";
import { articleStrings } from "./article-strings.js";
import { canTrashAfterArticle, parseArticleSaved } from "./article-saved.js";
import { codeNode } from "./nodes.js";

const saved = {
  title: "从全称肯定前件式到反证法",
  path: "wiki/articles/2026-12-14-modus-ponens.md",
  words: 2400,
};

function broken(): unknown {
  return { kind: "article-saved", error: articleStrings.broken };
}

describe("parseArticleSaved", () => {
  it("reads the title, path and word count", () => {
    expect(parseArticleSaved(JSON.stringify(saved))).toEqual({ kind: "article-saved", ...saved });
  });

  it("trims the title", () => {
    expect(parseArticleSaved(JSON.stringify({ ...saved, title: "  一篇文章  " }))).toMatchObject({
      title: "一篇文章",
    });
  });

  it("rejects text that is not JSON", () => {
    expect(parseArticleSaved("不是 JSON")).toEqual(broken());
    expect(parseArticleSaved("")).toEqual(broken());
  });

  it("rejects a path outside wiki/articles/", () => {
    expect(parseArticleSaved(JSON.stringify({ ...saved, path: "wiki/knowledge/x.md" }))).toEqual(broken());
    expect(parseArticleSaved(JSON.stringify({ ...saved, path: "articles/x.md" }))).toEqual(broken());
    expect(parseArticleSaved(JSON.stringify({ ...saved, path: 42 }))).toEqual(broken());
  });

  it("rejects a word count that is not a non-negative integer", () => {
    for (const words of [-1, 1.5, "2400", null, undefined]) {
      expect(parseArticleSaved(JSON.stringify({ ...saved, words }))).toEqual(broken());
    }
  });

  it("rejects a missing or blank title", () => {
    expect(parseArticleSaved(JSON.stringify({ ...saved, title: "   " }))).toEqual(broken());
    expect(parseArticleSaved(JSON.stringify({ path: saved.path, words: saved.words }))).toEqual(broken());
  });

  it("is reachable from the article-saved fence", () => {
    expect(codeNode("article-saved", JSON.stringify(saved))).toEqual({ kind: "article-saved", ...saved });
    expect(codeNode("Article-Saved", JSON.stringify(saved))).toEqual({ kind: "article-saved", ...saved });
  });
});

describe("canTrashAfterArticle", () => {
  it("asks in a free session, and when the role is unknown", () => {
    expect(canTrashAfterArticle({ kind: "free" })).toBe(true);
    expect(canTrashAfterArticle(null)).toBe(true);
    expect(canTrashAfterArticle(undefined)).toBe(true);
  });

  it("does not ask in a course, control, book or domain session", () => {
    const roles: SessionRole[] = [
      { kind: "course", slug: "discrete-math-epp" },
      { kind: "control" },
      { kind: "book", slug: "epp" },
      { kind: "domain", subject: "discrete" },
    ];
    for (const role of roles) expect(canTrashAfterArticle(role)).toBe(false);
  });
});
