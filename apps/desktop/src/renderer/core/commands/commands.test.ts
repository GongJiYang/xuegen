import { describe, expect, it } from "vitest";
import type { CommandInfo } from "@shared/protocol.js";
import {
  BUILTIN_COMMANDS,
  allCommands,
  filterCommands,
  groupCommands,
  isUnknownCommand,
  moveSelection,
  opensSlashMenu,
  rankCommands,
  slashToken,
} from "./commands.js";

const SKILLS: CommandInfo[] = [
  { name: "diagram", description: "用字符图讲解", source: "skill" },
  { name: "wiki-save", description: "把内容写进 wiki", source: "skill" },
  { name: "teach", description: "Teach one topic", source: "skill" },
];

describe("command table", () => {
  it("keeps only the three 上课 commands as built-ins", () => {
    expect(BUILTIN_COMMANDS.map((entry) => entry.command)).toEqual(["/总结", "/制卡", "/收课"]);
    expect(BUILTIN_COMMANDS.every((entry) => entry.group === "上课")).toBe(true);
  });

  it("appends one /skill: entry per agent command", () => {
    const all = allCommands(SKILLS);
    expect(all).toHaveLength(BUILTIN_COMMANDS.length + SKILLS.length);
    expect(all.some((entry) => entry.command === "/skill:diagram")).toBe(true);
    expect(all.filter((entry) => entry.group === "技能")).toHaveLength(SKILLS.length);
  });

  it("hides the 上课 group outside a course session", () => {
    const all = allCommands(SKILLS, [], false);
    expect(all.some((entry) => entry.group === "上课")).toBe(false);
    expect(all.map((entry) => entry.command)).not.toContain("/总结");
    expect(all.map((entry) => entry.command)).not.toContain("/制卡");
    expect(all.map((entry) => entry.command)).not.toContain("/收课");
    expect(allCommands(SKILLS, [], true).some((entry) => entry.group === "上课")).toBe(true);
  });

  it("drops a disabled skill from the menu immediately", () => {
    const all = allCommands(SKILLS, ["diagram"]);
    expect(all.some((entry) => entry.command === "/skill:diagram")).toBe(false);
    expect(all.some((entry) => entry.command === "/skill:wiki-save")).toBe(true);
    expect(
      allCommands(SKILLS, ["diagram", "wiki-save", "teach"]).filter((entry) => entry.group === "技能"),
    ).toHaveLength(0);
  });

  it("shows only the three built-ins on an empty query in a course session", () => {
    const all = allCommands(SKILLS);
    expect(filterCommands(all, "").map((entry) => entry.command)).toEqual(["/总结", "/制卡", "/收课"]);
    expect(rankCommands(all, "").map((entry) => entry.command)).toEqual(["/总结", "/制卡", "/收课"]);
  });

  it("shows the skills on an empty query outside a course session", () => {
    const all = allCommands(SKILLS, [], false);
    expect(all.every((entry) => entry.group === "技能")).toBe(true);
    expect(filterCommands(all, "").map((entry) => entry.command)).toEqual([
      "/skill:diagram",
      "/skill:wiki-save",
      "/skill:teach",
    ]);
    expect(rankCommands(all, "").map((entry) => entry.command)).toEqual([
      "/skill:diagram",
      "/skill:wiki-save",
      "/skill:teach",
    ]);
  });

  it("does not match the removed commands when typing their names", () => {
    const all = allCommands(SKILLS);
    expect(filterCommands(all, "新会话").map((entry) => entry.command)).not.toContain("/新会话");
    expect(filterCommands(all, "进度").map((entry) => entry.command)).not.toContain("/进度");
    expect(filterCommands(all, "总结").map((entry) => entry.command)).toEqual(["/总结"]);
  });

  it("filters by command, description, and group", () => {
    const all = allCommands(SKILLS);
    expect(filterCommands(all, "").some((entry) => entry.group === "技能")).toBe(false);
    expect(filterCommands(all, "制卡").map((entry) => entry.command)).toEqual(["/制卡"]);
    expect(filterCommands(all, "起草").map((entry) => entry.command)).toEqual(["/制卡"]);
    expect(filterCommands(all, "字符图").map((entry) => entry.command)).toEqual(["/skill:diagram"]);
  });

  it("hides skills on an empty query but still finds them when typing", () => {
    const all = allCommands(SKILLS);
    expect(rankCommands(all, "").every((entry) => entry.group !== "技能")).toBe(true);
    expect(filterCommands(all, "").every((entry) => entry.group !== "技能")).toBe(true);
    expect(rankCommands(all, "讲课").some((entry) => entry.command === "/skill:teach")).toBe(true);
  });

  it("groups in the design's stable order and drops empty groups", () => {
    const groups = groupCommands(filterCommands(allCommands(SKILLS), "skill"));
    expect(groups).toHaveLength(1);
    expect(groups[0]?.group).toBe("技能");
  });

  it("ranks an exact name match first so Enter runs the intended command", () => {
    const all = allCommands(SKILLS);
    expect(rankCommands(all, "收课")[0]?.command).toBe("/收课");
    expect(rankCommands(all, "总结")[0]?.command).toBe("/总结");
  });

  it("ranks a name prefix above a description hit", () => {
    const all = allCommands(SKILLS);
    expect(rankCommands(all, "制")[0]?.command).toBe("/制卡");
    expect(rankCommands(all, "收")[0]?.command).toBe("/收课");
  });

  it("keeps the table order for equal ranks and returns the list for an empty query", () => {
    const all = allCommands(SKILLS);
    expect(rankCommands(all, "")).toEqual(BUILTIN_COMMANDS);
    const ranked = rankCommands(all, "课");
    expect(ranked[0]?.command).toBe("/收课");
  });

  it("moves the selection with wraparound and handles an empty list", () => {
    expect(moveSelection(0, 1, 3)).toBe(1);
    expect(moveSelection(2, 1, 3)).toBe(0);
    expect(moveSelection(0, -1, 3)).toBe(2);
    expect(moveSelection(0, 1, 0)).toBe(0);
  });

  it("opens the menu only when the text starts with a slash", () => {
    expect(opensSlashMenu("/")).toBe(true);
    expect(opensSlashMenu("/继续")).toBe(true);
    expect(opensSlashMenu(" 继续")).toBe(false);
  });

  it("extracts only the leading slash token", () => {
    expect(slashToken("/skill:diagram 画一下")).toBe("/skill:diagram");
    expect(slashToken("  /制卡 ")).toBe("/制卡");
    expect(slashToken("你好")).toBeNull();
  });

  it("flags an unknown slash command but allows skills and plain text", () => {
    const all = allCommands(SKILLS);
    expect(isUnknownCommand("/总结", all)).toBe(false);
    expect(isUnknownCommand("/总控", all)).toBe(true);
    expect(isUnknownCommand("/新会话", all)).toBe(true);
    expect(isUnknownCommand("/进度", all)).toBe(true);
    expect(isUnknownCommand("/skill:diagram", all)).toBe(false);
    expect(isUnknownCommand("/skill:article 帮我写", all)).toBe(false);
    expect(isUnknownCommand("普通消息", all)).toBe(false);
    expect(isUnknownCommand("/新会话节", all)).toBe(true);
    expect(isUnknownCommand("/没有这个", all)).toBe(true);
  });
});
