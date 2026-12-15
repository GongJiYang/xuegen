import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { keyEnvName } from "./key-store.js";

export const MCP_FILE = "mcp.json";
export const TAVILY_URL = "https://mcp.tavily.com/mcp/";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function backupStamp(date: Date): string {
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${day}-${time}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => deepEqual(item, right[index]));
  }
  if (isRecord(left) && isRecord(right)) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) return false;
    return leftKeys.every((key) => key in right && deepEqual(left[key], right[key]));
  }
  return false;
}

function readMcp(home: string): Record<string, unknown> {
  const target = join(home, MCP_FILE);
  if (!existsSync(target)) return { mcpServers: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(target, "utf8"));
  } catch {
    throw new Error("mcp.json 不是合法的 JSON，没有改动");
  }
  if (!isRecord(parsed)) throw new Error("mcp.json 不是合法的 JSON，没有改动");
  if (parsed.mcpServers !== undefined && !isRecord(parsed.mcpServers)) {
    throw new Error("mcp.json 不是合法的 JSON，没有改动");
  }
  return parsed;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function setTavilyHeader(home: string, on: boolean, now: Date = new Date()): void {
  const target = join(home, MCP_FILE);
  const exists = existsSync(target);
  const original = readMcp(home);
  const next = cloneJson(original);
  if (!isRecord(next.mcpServers)) next.mcpServers = {};
  const servers = next.mcpServers as Record<string, unknown>;

  if (on) {
    if (!isRecord(servers.tavily)) {
      servers.tavily = { url: TAVILY_URL, exposure: "deferred" };
    }
    const tavily = servers.tavily as Record<string, unknown>;
    const headers = isRecord(tavily.headers) ? tavily.headers : {};
    tavily.headers = {
      ...headers,
      Authorization: `Bearer \${${keyEnvName("tavily")}}`,
    };
  } else {
    const tavily = servers.tavily;
    if (isRecord(tavily) && isRecord(tavily.headers) && "Authorization" in tavily.headers) {
      const headers = { ...tavily.headers };
      delete headers.Authorization;
      if (Object.keys(headers).length === 0) delete tavily.headers;
      else tavily.headers = headers;
    }
  }

  if (deepEqual(original, next)) return;
  mkdirSync(home, { recursive: true, mode: 0o700 });
  if (exists) copyFileSync(target, join(home, `${MCP_FILE}.bak-keys-${backupStamp(now)}`));
  const temp = `${target}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, target);
}
