// @vitest-environment node

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import { cardsInfoArgs, createCardsInfoExtension } from "./cards-info-tool.js";
import type { RunExecFile } from "./run-script.js";

const VAULT = "/vault";
const REPO = "/repo";
const SCRIPT = join("skills", "wiki-save", "flashcards.mjs");

type Params = Record<string, never>;

describe("cardsInfoArgs — argv 逐字", () => {
  it("stats 带库根与 --json", () => {
    expect(cardsInfoArgs(VAULT)).toEqual(["stats", "/vault", "--json"]);
  });
});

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
  const home = mkdtempSync(join(tmpdir(), "xuegen-cards-tool-"));
  if (vault !== null) writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  return home;
}

interface CapturedTool {
  name: string;
  label: string;
  description: string;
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
  const factory = createCardsInfoExtension({ repo, home, execFile: exec });
  await factory({
    registerTool(definition: unknown) {
      captured = definition as CapturedTool;
    },
    on() {
      return () => {};
    },
  } as unknown as Parameters<typeof factory>[0]);
  if (captured === null) throw new Error("cards_info was not registered");
  return captured;
}

describe("cards_info — execute 把脚本输出交回模型", () => {
  it("注册的名字、标题与说明", async () => {
    const home = homeWithVault(VAULT);
    try {
      const definition = await tool(fakeExec({}), home);
      expect(definition.name).toBe("cards_info");
      expect(definition.label).toBe("卡片统计");
      expect(definition.description).toContain("代替 bash 跑 flashcards.mjs stats");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("退出码 0：stdout 原样返回，不算错误", async () => {
    const home = homeWithVault(VAULT);
    try {
      const text = '{"total":0}\n';
      const exec = fakeExec({ stdout: text });
      const result = await (await tool(exec, home)).execute("1", {});
      expect(result.isError).toBeUndefined();
      expect(result.content[0]).toEqual({ type: "text", text });
      const [call] = exec.calls;
      expect(call?.file).toBe(process.execPath);
      expect(call?.args[0]).toBe(join(REPO, SCRIPT));
      expect(call?.args.slice(1)).toEqual(cardsInfoArgs(VAULT));
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("退出码非 0：标记 isError，stderr 交给模型", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ error: new Error("exit 1"), stderr: "flashcards: 没有卡片\n" });
      const result = await (await tool(exec, home)).execute("2", {});
      expect(result.isError).toBe(true);
      expect(result.content[0]).toEqual({ type: "text", text: "flashcards: 没有卡片\n" });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("退出码非 0 且什么都没打印时退回错误消息", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ error: new Error("spawn 失败") });
      const result = await (await tool(exec, home)).execute("3", {});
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
      await expect((await tool(exec, home)).execute("4", {})).rejects.toThrow(/读不到库的位置/);
      expect(exec.calls).toEqual([]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
