import { describe, expect, it } from "vitest";
import { normalizeLearning } from "@shared/learning-flow/settings.js";
import { flowLanes, learningGroups, learningSummary } from "./view.js";

describe("learningGroups", () => {
  it("按分组顺序给出三组和每行字段", () => {
    const groups = learningGroups({});
    expect(groups.map((group) => group.title)).toEqual(["讲课", "收课与复习", "读书"]);
    expect(groups[0]?.rows.map((row) => row.key)).toEqual([
      "depth",
      "length",
      "points",
      "recall",
      "think",
      "review",
      "ahead",
      "autoLink",
    ]);
    const depth = groups[0]?.rows[0];
    expect(depth).toMatchObject({
      key: "depth",
      title: "讲解深浅",
      note: "用多少术语、推导到多深",
      kind: "choice",
      value: "standard",
      changed: false,
      locked: false,
    });
    if (depth?.kind !== "choice") throw new Error("depth should be a choice");
    expect(depth.options.map((item) => item.label)).toEqual(["大白话", "标准", "深入"]);
  });

  it("页数行带范围、步长，改了标记 changed", () => {
    const settings = normalizeLearning({ segmentPages: 25 });
    const rows = learningGroups(settings).flatMap((group) => group.rows);
    const pages = rows.find((row) => row.key === "segmentPages");
    expect(pages).toMatchObject({
      kind: "pages",
      value: 25,
      min: 10,
      max: 40,
      increment: 5,
      changed: true,
    });
  });

  it("依赖的开关关着时换说明并置灰；做卡张数例外，仍可调", () => {
    const settings = normalizeLearning({ offerCards: false, weekly: false });
    const rows = learningGroups(settings).flatMap((group) => group.rows);
    const cardCount = rows.find((row) => row.key === "cardCount");
    expect(cardCount?.note).toBe("「收课后提议做卡」已关，只在你打 /制卡 时有用");
    expect(cardCount?.locked).toBe(false);
    const weeklyCount = rows.find((row) => row.key === "weeklyCount");
    expect(weeklyCount?.note).toBe("「周核实」已关，这项不起作用");
    expect(weeklyCount?.locked).toBe(true);
  });
});

describe("flowLanes", () => {
  it("去掉 minor 步骤，按五条道分组", () => {
    const lanes = flowLanes({});
    expect(lanes.map((lane) => lane.lane)).toEqual(["立计划", "上课", "收课", "读书", "回顾与调整"]);
    const ids = lanes.flatMap((lane) => lane.cells.map((cell) => cell.id));
    expect(ids).not.toContain("change-plan");
    expect(ids).not.toContain("ask-user");
    expect(ids).toContain("open");
    const open = lanes.flatMap((lane) => lane.cells).find((cell) => cell.id === "open");
    expect(open).toMatchObject({
      name: "开课",
      byName: "学根做",
      optionKeys: ["points", "recall"],
      changed: false,
      off: false,
    });
  });

  it("画布讲课靠另问一次，能调深浅、篇幅、想一想和预写", () => {
    const cells = flowLanes({}).flatMap((lane) => lane.cells);
    expect(cells.find((cell) => cell.id === "canvas-teach")).toMatchObject({
      name: "画布讲课",
      byName: "另问一次",
      optionKeys: ["depth", "length", "think", "ahead"],
    });
  });

  it("画布提问和画布答题也靠另问一次；think 关时答题算关掉", () => {
    const cells = flowLanes({}).flatMap((lane) => lane.cells);
    expect(cells.find((cell) => cell.id === "canvas-ask")).toMatchObject({
      name: "画布提问",
      byName: "另问一次",
      optionKeys: ["depth"],
    });
    expect(cells.find((cell) => cell.id === "canvas-grade")).toMatchObject({
      name: "画布答题",
      byName: "另问一次",
      optionKeys: ["think"],
      off: false,
    });
    const off = flowLanes(normalizeLearning({ think: false })).flatMap((lane) => lane.cells);
    expect(off.find((cell) => cell.id === "canvas-grade")?.off).toBe(true);
  });

  it("画布连线也靠另问一次，autoLink 关时算关掉", () => {
    const cells = flowLanes({}).flatMap((lane) => lane.cells);
    expect(cells.find((cell) => cell.id === "canvas-link")).toMatchObject({
      name: "画布连线",
      byName: "另问一次",
      optionKeys: ["autoLink"],
      off: false,
    });
    const off = flowLanes(normalizeLearning({ autoLink: false })).flatMap((lane) => lane.cells);
    expect(off.find((cell) => cell.id === "canvas-link")?.off).toBe(true);
  });

  it("只关回忆题不算开课关掉；周核实关掉算 off", () => {
    const settings = normalizeLearning({ recall: false, weekly: false, weeklyCount: "few" });
    const cells = flowLanes(settings).flatMap((lane) => lane.cells);
    expect(cells.find((cell) => cell.id === "open")?.off).toBe(false);
    expect(cells.find((cell) => cell.id === "weekly")?.off).toBe(true);
    expect(cells.find((cell) => cell.id === "weekly")?.changed).toBe(true);
  });

  it("做卡开关关掉但做卡张数仍可调时不算 off", () => {
    const settings = normalizeLearning({ offerCards: false, cardCount: "few" });
    const cells = flowLanes(settings).flatMap((lane) => lane.cells);
    expect(cells.find((cell) => cell.id === "cards")?.off).toBe(false);
    expect(cells.find((cell) => cell.id === "cards")?.changed).toBe(true);
  });
});

describe("learningSummary", () => {
  it("默认也写出默认关着的步骤", () => {
    expect(learningSummary({})).toBe("都是默认 · 关着：课后读");
  });

  it("数改了哪些项，再列出关着的开关", () => {
    const settings = normalizeLearning({ depth: "deep", recall: false, weekly: false });
    expect(learningSummary(settings)).toBe("改了 3 项 · 关着：开场回忆题、课后读、周核实");
  });

  it("关着的顺序按选项表", () => {
    const settings = normalizeLearning({ afterRead: true, offerCards: false });
    expect(learningSummary(settings)).toBe("改了 2 项 · 关着：收课后提议做卡");
  });
});
