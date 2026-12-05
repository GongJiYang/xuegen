// showBlock：每个侧栏页只画它那几块，all（专注模式等）照旧全画。
import { describe, expect, it } from "vitest";
import { showBlock, type NavSection } from "./nav-section.js";

const BLOCKS = ["strip", "today", "week", "domain", "progress", "shelf", "cards"] as const;

function visible(section: NavSection): string[] {
  return BLOCKS.filter((block) => showBlock(section, block));
}

describe("showBlock", () => {
  it("all 显示全部块", () => {
    expect(visible("all")).toEqual([...BLOCKS]);
  });

  it("today 只显示统计条和今天", () => {
    expect(visible("today")).toEqual(["strip", "today"]);
  });

  it("planbook 只显示周表和总进度", () => {
    expect(visible("planbook")).toEqual(["week", "progress"]);
  });

  it("shelf 只显示书房", () => {
    expect(visible("shelf")).toEqual(["shelf"]);
  });

  it("domain 只显示领域", () => {
    expect(visible("domain")).toEqual(["domain"]);
  });

  it("cards 页不显示任何总控块（卡片交给完整面板）", () => {
    expect(visible("cards")).toEqual([]);
  });
});
