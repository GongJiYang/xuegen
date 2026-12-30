import { describe, expect, it } from "vitest";
import { isBodySection } from "./section-body.js";

const NON_BODY = [
  "cover",
  "title page",
  "half title",
  "copyright",
  "copyright page",
  "dedication",
  "contents",
  "table of contents",
  "brief contents",
  "preface",
  "foreword",
  "acknowledgments",
  "acknowledgements",
  "About the Author",
  "about the authors",
  "list of figures",
  "list of tables",
  "list of symbols",
  "index",
  "bibliography",
  "references",
  "answers",
  "封面",
  "扉页",
  "书名页",
  "版权",
  "版权页",
  "献词",
  "目录",
  "前言",
  "序",
  "序言",
  "致谢",
  "关于作者",
  "作者简介",
  "图目录",
  "表目录",
  "符号表",
  "索引",
  "参考文献",
  "答案",
];

describe("isBodySection", () => {
  it.each(NON_BODY)("%s is not body", (title) => {
    expect(isBodySection(title)).toBe(false);
  });

  it("ignores surrounding punctuation, spaces and letter case", () => {
    expect(isBodySection("  (PREFACE)  ")).toBe(false);
    expect(isBodySection("—Table of Contents—")).toBe(false);
    expect(isBodySection("《目录》")).toBe(false);
  });

  it("treats numbered sections and chapters as body", () => {
    expect(isBodySection("§1.1")).toBe(true);
    expect(isBodySection("5.2 Orbit")).toBe(true);
    expect(isBodySection("第 9 章 索引")).toBe(true);
    expect(isBodySection("第 9 章")).toBe(true);
    expect(isBodySection("Chapter 9 Index")).toBe(true);
  });

  it("treats other titles as body", () => {
    expect(isBodySection("目录结构")).toBe(true);
    expect(isBodySection("索引与查找")).toBe(true);
    expect(isBodySection("Prefaces and Logic")).toBe(true);
    expect(isBodySection("1 Introduction")).toBe(true);
    expect(isBodySection("Exercises")).toBe(true);
  });
});
