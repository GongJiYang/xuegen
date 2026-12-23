// showBlock：每个侧栏页只画它那几块，all（专注模式等）照旧全画。
import { describe, expect, it } from "vitest";
import { showBlock, type NavSection } from "./nav-section.js";

const BLOCKS = ["strip", "today", "week", "domain", "progress", "shelf", "routine", "cards"] as const;

function visible(section: NavSection): string[] {
  return BLOCKS.filter((block) => showBlock(section, block));
}

describe("showBlock", () => {
  it("all 画总控各块；每日必做只在它自己的页", () => {
    expect(visible("all")).toEqual(["strip", "today", "week", "domain", "progress", "shelf", "cards"]);
  });

  it("today 只显示今天（统计条的数字进了侧栏）", () => {
    expect(visible("today")).toEqual(["today"]);
  });

  it("planbook 只显示周表和总进度", () => {
    expect(visible("planbook")).toEqual(["week", "progress"]);
  });

  it("shelf 只显示书房", () => {
    expect(visible("shelf")).toEqual(["shelf"]);
  });

  it("routine 页只显示每日必做块", () => {
    expect(visible("routine")).toEqual(["routine"]);
  });

  it("map 页自己画地图，总控各块都不画", () => {
    expect(visible("map")).toEqual([]);
  });

  it("流程与设定页自己画，总控各块都不画", () => {
    expect(visible("learning")).toEqual([]);
  });

  it("画布页自己画，总控各块都不画", () => {
    expect(visible("canvas")).toEqual([]);
  });

  it("cards 块在 routine 页以外都不画（卡片已挪进技能与设置）", () => {
    for (const section of ["today", "planbook", "shelf", "routine", "subject"] as const) {
      expect(visible(section)).not.toContain("cards");
    }
  });
});
