import { describe, expect, it } from "vitest";
import type { SessionRole } from "../../shared/protocol.js";
import { isToolSearch, isWebTool, WEB_TOOL_PREFIXES, webAllowed, webDeniedReason } from "./web-tools.js";

describe("WEB_TOOL_PREFIXES", () => {
  it("只列合法的免费源：fetch、tavily、arxiv", () => {
    expect([...WEB_TOOL_PREFIXES]).toEqual(["mcp__fetch__", "mcp__tavily__", "mcp__arxiv__"]);
  });
});

describe("isWebTool", () => {
  it.each(["mcp__fetch__fetch", "mcp__tavily__search", "mcp__arxiv__search"])("%s 是联网工具", (name) => {
    expect(isWebTool(name)).toBe(true);
  });

  it.each(["mcp__foo__bar", "fetch", "mcp__fetch", "mcp__tavily", "read", "tool_search"])(
    "%s 不是联网工具",
    (name) => {
      expect(isWebTool(name)).toBe(false);
    },
  );
});

describe("isToolSearch", () => {
  it("只认 tool_search", () => {
    expect(isToolSearch("tool_search")).toBe(true);
    expect(isToolSearch("tool_search_extra")).toBe(false);
    expect(isToolSearch("mcp__fetch__fetch")).toBe(false);
  });
});

describe("webAllowed", () => {
  const roles: { role: SessionRole; allowed: boolean }[] = [
    { role: { kind: "control" }, allowed: true },
    { role: { kind: "domain", subject: "programming-paradigms" }, allowed: true },
    { role: { kind: "free" }, allowed: true },
    { role: { kind: "course", slug: "ctm" }, allowed: false },
    { role: { kind: "book", slug: "epp" }, allowed: false },
  ];

  it.each(roles)("$role.kind → $allowed", ({ role, allowed }) => {
    expect(webAllowed(role.kind)).toBe(allowed);
  });
});

describe("webDeniedReason", () => {
  it("照抄固定说法，带上角色的名字", () => {
    expect(webDeniedReason("课程会话（ctm）")).toBe("课程会话（ctm）不联网：查网页、搜论文请到总控或这一科的问答里问。");
    expect(webDeniedReason("书的会话（epp）")).toBe("书的会话（epp）不联网：查网页、搜论文请到总控或这一科的问答里问。");
  });
});
