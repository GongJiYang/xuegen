// @vitest-environment node
/**
 * `cycle_info`（`tools/cycle-info-tool.ts`，#193 1/2）。
 *
 * 两道检查分开测：参数拼装是纯函数，argv 逐字比对；`execute` 只负责把脚本的
 * 输出交回模型，所以注入假 `execFile`，按退出码分两条路径。
 *
 * 为什么这个工具存在：模型过去自己拼 `node cycle.mjs day … "<库根>"`（最近 10 天
 * 36 次），还要翻脚本路径、猜 `--today`；做成带严格参数的工具后只传 action / date。
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import { createCycleInfoExtension, cycleInfoArgs } from "./cycle-info-tool.js";
import type { RunExecFile } from "./run-script.js";

const VAULT = "/vault";
const REPO = "/repo";
const SCRIPT = join("skills", "cycle-plan", "cycle.mjs");

type Params = Parameters<typeof cycleInfoArgs>[0];

describe("cycleInfoArgs — argv 逐字", () => {
  it("day 带日期：加 --date、--today today、--json", () => {
    expect(cycleInfoArgs({ action: "day", date: "2026-11-17" }, VAULT)).toEqual([
      "day",
      "/vault",
      "--date",
      "2026-11-17",
      "--today",
      "today",
      "--json",
    ]);
  });

  it("week 不带日期：只有 --today today 与 --json", () => {
    expect(cycleInfoArgs({ action: "week" }, VAULT)).toEqual(["week", "/vault", "--today", "today", "--json"]);
  });

  it("overview 带日期：--date 与 --today 都在", () => {
    expect(cycleInfoArgs({ action: "overview", date: "2026-11-17" }, VAULT)).toEqual([
      "overview",
      "/vault",
      "--date",
      "2026-11-17",
      "--today",
      "today",
      "--json",
    ]);
  });

  it("check 只拼 action、vault 与 --json（不投影 --today）", () => {
    expect(cycleInfoArgs({ action: "check" }, VAULT)).toEqual(["check", "/vault", "--json"]);
  });

  it("缺 action 或 action 不认识时抛中文错，列出可用值", () => {
    const cases: Params[] = [{}, { action: "month" }, { action: "" }];
    for (const params of cases) {
      expect(() => cycleInfoArgs(params, VAULT), JSON.stringify(params)).toThrow(/缺少 action/);
      expect(() => cycleInfoArgs(params, VAULT), JSON.stringify(params)).toThrow(/day.*week.*overview.*check/);
    }
  });

  it("日期格式不对时抛中文错", () => {
    for (const date of ["2026-11", "2026/11/17", "20261117", ""]) {
      expect(() => cycleInfoArgs({ action: "day", date }, VAULT), date).toThrow(/date/);
      expect(() => cycleInfoArgs({ action: "day", date }, VAULT), date).toThrow(/YYYY-MM-DD/);
    }
  });

  it("check 带 date 时抛中文错（check 不收日期）", () => {
    expect(() => cycleInfoArgs({ action: "check", date: "2026-11-17" }, VAULT)).toThrow(/check/);
    expect(() => cycleInfoArgs({ action: "check", date: "2026-11-17" }, VAULT)).toThrow(/不收/);
  });
});

/** 假 `execFile`：记录调用，回放一个固定的结果。 */
function fakeExec(outcome: {
  error?: Error | null;
  stdout?: string;
  stderr?: string;
}): RunExecFile & { calls: { file: string; args: readonly string[] }[] } {
  const calls: { file: string; args: readonly string[] }[] = [];
  const run: RunExecFile = (file, args, _options, callback) => {
    calls.push({ file, args });
    callback(outcome.error ?? null, outcome.stdout ?? "", outcome.stderr ?? "");
  };
  return Object.assign(run, { calls });
}

function homeWithVault(vault: string | null): string {
  const home = mkdtempSync(join(tmpdir(), "xuegen-cycle-tool-"));
  if (vault !== null) writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  return home;
}

interface CapturedTool {
  execute(
    toolCallId: string,
    params: Params,
    signal?: AbortSignal,
    onUpdate?: undefined,
    ctx?: unknown,
  ): Promise<AgentToolResult<undefined>>;
}

async function tool(exec: RunExecFile, home: string, repo = REPO): Promise<CapturedTool> {
  let captured: CapturedTool | null = null;
  const factory = createCycleInfoExtension({ repo, home, execFile: exec });
  await factory({
    registerTool(definition: unknown) {
      captured = definition as CapturedTool;
    },
    on() {
      return () => {};
    },
  } as unknown as Parameters<typeof factory>[0]);
  if (captured === null) throw new Error("cycle_info was not registered");
  return captured;
}

describe("cycle_info — execute 把脚本输出交回模型", () => {
  it("退出码 0：stdout 原样返回，不算错误", async () => {
    const home = homeWithVault(VAULT);
    try {
      const text = '{"date":"2026-11-17"}\n';
      const exec = fakeExec({ stdout: text });
      const result = await (await tool(exec, home)).execute("1", { action: "day", date: "2026-11-17" });
      expect(result.isError).toBeUndefined();
      expect(result.content[0]).toEqual({ type: "text", text });
      const [call] = exec.calls;
      expect(call?.file).toBe(process.execPath);
      expect(call?.args[0]).toBe(join(REPO, SCRIPT));
      expect(call?.args.slice(1)).toEqual(cycleInfoArgs({ action: "day", date: "2026-11-17" }, VAULT));
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("退出码非 0：标记 isError，stderr 交给模型", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ error: new Error("exit 1"), stderr: "cycle: 没有周期页\n" });
      const result = await (await tool(exec, home)).execute("2", { action: "check" });
      expect(result.isError).toBe(true);
      expect(result.content[0]).toEqual({ type: "text", text: "cycle: 没有周期页\n" });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("退出码非 0 且什么都没打印时退回错误消息", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ error: new Error("spawn 失败") });
      const result = await (await tool(exec, home)).execute("3", { action: "week" });
      expect(result.isError).toBe(true);
      expect(result.content[0]).toEqual({ type: "text", text: "spawn 失败" });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("没有库时抛中文错，不跑脚本", async () => {
    const home = homeWithVault(null);
    try {
      const exec = fakeExec({ stdout: "不该出现" });
      await expect((await tool(exec, home)).execute("4", { action: "day" })).rejects.toThrow(/读不到库的位置/);
      expect(exec.calls).toEqual([]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
