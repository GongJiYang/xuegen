// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MCP_FILE, TAVILY_URL, setTavilyHeader } from "./mcp-file.js";

const homes: string[] = [];

function tempHome(): string {
  const home = mkdtempSync(join(tmpdir(), "xuegen-mcp-"));
  homes.push(home);
  return home;
}

function readMcp(home: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(home, MCP_FILE), "utf8")) as Record<string, unknown>;
}

const FIXED_NOW = new Date(2026, 11, 10, 9, 8, 7);
const AUTH = "Bearer ${XUEGEN_KEY_TAVILY_API_KEY}";

afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

describe("setTavilyHeader", () => {
  it("新建 tavily 条目，写两空格缩进和末尾换行，权限 0600，不产生备份", () => {
    const home = tempHome();
    setTavilyHeader(home, true, FIXED_NOW);
    const raw = readFileSync(join(home, MCP_FILE), "utf8");
    expect(raw.endsWith("\n")).toBe(true);
    expect(raw).toContain('\n  "mcpServers"');
    const data = readMcp(home);
    expect(data.mcpServers).toEqual({
      tavily: { url: TAVILY_URL, exposure: "deferred", headers: { Authorization: AUTH } },
    });
    expect(statSync(join(home, MCP_FILE)).mode & 0o777).toBe(0o600);
    expect(readdirSync(home)).toEqual([MCP_FILE]);
  });

  it("已有 tavily、其他 header 和其他服务器都保留，只加 Authorization", () => {
    const home = tempHome();
    writeFileSync(
      join(home, MCP_FILE),
      `${JSON.stringify(
        {
          theme: "dark",
          mcpServers: {
            tavily: { url: TAVILY_URL, exposure: "direct", headers: { "X-A": "1" } },
            other: { url: "https://example.com/mcp", headers: { "X-B": "2" } },
          },
        },
        null,
        2,
      )}\n`,
    );
    setTavilyHeader(home, true, FIXED_NOW);
    const data = readMcp(home) as {
      theme: string;
      mcpServers: Record<string, { url: string; exposure?: string; headers?: Record<string, string> }>;
    };
    expect(data.theme).toBe("dark");
    expect(data.mcpServers.other).toEqual({ url: "https://example.com/mcp", headers: { "X-B": "2" } });
    expect(data.mcpServers.tavily).toEqual({
      url: TAVILY_URL,
      exposure: "direct",
      headers: { "X-A": "1", Authorization: AUTH },
    });
  });

  it("关闭时只删 Authorization，headers 空了就删 headers", () => {
    const home = tempHome();
    setTavilyHeader(home, true, FIXED_NOW);
    writeFileSync(
      join(home, MCP_FILE),
      `${JSON.stringify(
        {
          mcpServers: {
            tavily: {
              url: TAVILY_URL,
              exposure: "deferred",
              headers: { Authorization: AUTH, "X-A": "1" },
            },
          },
        },
        null,
        2,
      )}\n`,
    );
    setTavilyHeader(home, false, FIXED_NOW);
    const kept = readMcp(home) as {
      mcpServers: { tavily: { headers?: Record<string, string> } };
    };
    expect(kept.mcpServers.tavily.headers).toEqual({ "X-A": "1" });

    setTavilyHeader(home, true, FIXED_NOW);
    writeFileSync(
      join(home, MCP_FILE),
      `${JSON.stringify(
        { mcpServers: { tavily: { url: TAVILY_URL, headers: { Authorization: AUTH } } } },
        null,
        2,
      )}\n`,
    );
    setTavilyHeader(home, false, FIXED_NOW);
    const bare = readMcp(home) as { mcpServers: { tavily: Record<string, unknown> } };
    expect(bare.mcpServers.tavily).toEqual({ url: TAVILY_URL });
    expect("headers" in bare.mcpServers.tavily).toBe(false);
  });

  it("关闭时本来就没有 tavily，不写文件也不改 mtime", () => {
    const home = tempHome();
    const file = join(home, MCP_FILE);
    writeFileSync(file, `${JSON.stringify({ mcpServers: { other: { url: "https://example.com" } } }, null, 2)}\n`);
    const old = new Date(2020, 0, 1);
    utimesSync(file, old, old);
    const before = statSync(file).mtimeMs;
    setTavilyHeader(home, false, FIXED_NOW);
    expect(statSync(file).mtimeMs).toBe(before);
  });

  it("内容没变化时不写文件", () => {
    const home = tempHome();
    const file = join(home, MCP_FILE);
    writeFileSync(
      file,
      `${JSON.stringify(
        { mcpServers: { tavily: { url: TAVILY_URL, exposure: "deferred", headers: { Authorization: AUTH } } } },
        null,
        2,
      )}\n`,
    );
    const old = new Date(2020, 0, 1);
    utimesSync(file, old, old);
    const before = statSync(file).mtimeMs;
    setTavilyHeader(home, true, FIXED_NOW);
    expect(statSync(file).mtimeMs).toBe(before);
  });

  it("mcp.json 乱码时抛错且原文件不变", () => {
    const home = tempHome();
    const file = join(home, MCP_FILE);
    writeFileSync(file, "{ bad json");
    expect(() => setTavilyHeader(home, true, FIXED_NOW)).toThrow(
      "mcp.json 不是合法的 JSON，没有改动",
    );
    expect(readFileSync(file, "utf8")).toBe("{ bad json");
  });

  it("写之前备份原文件，备份名用本地时间", () => {
    const home = tempHome();
    const file = join(home, MCP_FILE);
    const original = `${JSON.stringify({ mcpServers: {} }, null, 2)}\n`;
    writeFileSync(file, original);
    setTavilyHeader(home, true, FIXED_NOW);
    const backup = join(home, "mcp.json.bak-keys-20261210-090807");
    expect(existsSync(backup)).toBe(true);
    expect(readFileSync(backup, "utf8")).toBe(original);
  });

  it("文件里只有环境变量字面量，没有真实密钥", () => {
    const home = tempHome();
    setTavilyHeader(home, true, FIXED_NOW);
    const raw = readFileSync(join(home, MCP_FILE), "utf8");
    expect(raw).toContain("${XUEGEN_KEY_TAVILY_API_KEY}");
    expect(raw).toContain("Bearer ${XUEGEN_KEY_TAVILY_API_KEY}");
  });
});
