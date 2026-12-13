import type { SessionRole } from "../../shared/protocol.js";

export const WEB_TOOL_PREFIXES: readonly string[] = ["mcp__fetch__", "mcp__tavily__", "mcp__arxiv__"];

export function isWebTool(name: string): boolean {
  return WEB_TOOL_PREFIXES.some((prefix) => name.startsWith(prefix));
}

export function isToolSearch(name: string): boolean {
  return name === "tool_search";
}

export function webAllowed(kind: SessionRole["kind"]): boolean {
  return kind === "control" || kind === "domain" || kind === "free";
}

export function webDeniedReason(label: string): string {
  return `${label}不联网：查网页、搜论文请到总控或这一科的问答里问。`;
}
