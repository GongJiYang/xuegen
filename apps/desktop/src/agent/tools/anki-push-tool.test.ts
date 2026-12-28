// @vitest-environment node

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import { ankiPushArgs, createAnkiPushExtension } from "./anki-push-tool.js";
import type { RunExecFile } from "./run-script.js";

const VAULT = "/vault";
const REPO = "/repo";
const SCRIPT = join("skills", "wiki-save", "anki-sync.mjs");

type Params = { dryRun?: boolean | undefined };

describe("ankiPushArgs — argv 逐字", () => {
  it("不试运行时只有 push、库根与 --json", () => {
    expect(ankiPushArgs(VAULT, false)).toEqual(["push", "/vault", "--json"]);
  });

  it("dryRun 时多一个 --dry-run", () => {
    expect(ankiPushArgs(VAULT, true)).toEqual(["push", "/vault", "--dry-run", "--json"]);
  });
});

function fakeExec(outcome: {
  error?: Error | null;
  stdout?: string;
  stderr?: string;
}): RunExecFile & { calls: { file: string; args: readonly string[]; env: NodeJS.ProcessEnv }[] } {
  const calls: { file: string; args: readonly string[]; env: NodeJS.ProcessEnv }[] = [];
  const run: RunExecFile = (file, args, options, callback) => {
    calls.push({ file, args, env: options.env });
    callback(outcome.error ?? null, outcome.stdout ?? "", outcome.stderr ?? "");
  };
  return Object.assign(run, { calls });
}

function homeWithVault(vault: string | null): string {
  const home = mkdtempSync(join(tmpdir(), "xuegen-anki-tool-"));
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
  const factory = createAnkiPushExtension({ repo, home, execFile: exec });
  await factory({
    registerTool(definition: unknown) {
      captured = definition as CapturedTool;
    },
    on() {
      return () => {};
    },
  } as unknown as Parameters<typeof factory>[0]);
  if (captured === null) throw new Error("anki_push was not registered");
  return captured;
}

describe("anki_push — execute 把脚本输出交回模型", () => {
  it("注册的名字、标题与说明", async () => {
    const home = homeWithVault(VAULT);
    try {
      const definition = await tool(fakeExec({}), home);
      expect(definition.name).toBe("anki_push");
      expect(definition.label).toBe("同步到 Anki");
      expect(definition.description).toContain("代替 bash 跑 anki-sync.mjs push");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("退出码 0：stdout 原样返回，不算错误", async () => {
    const home = homeWithVault(VAULT);
    try {
      const text = '{"added":3}\n';
      const exec = fakeExec({ stdout: text });
      const result = await (await tool(exec, home)).execute("1", {});
      expect(result.isError).toBeUndefined();
      expect(result.content[0]).toEqual({ type: "text", text });
      const [call] = exec.calls;
      expect(call?.file).toBe(process.execPath);
      expect(call?.args[0]).toBe(join(REPO, SCRIPT));
      expect(call?.args.slice(1)).toEqual(ankiPushArgs(VAULT, false));
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("dryRun 时脚本收到 --dry-run", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ stdout: "{}\n" });
      await (await tool(exec, home)).execute("2", { dryRun: true });
      expect(exec.calls[0]?.args.slice(1)).toEqual(ankiPushArgs(VAULT, true));
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("退出码非 0：标记 isError，stderr 交给模型", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ error: new Error("exit 1"), stderr: "anki-sync: 连不上 AnkiConnect\n" });
      const result = await (await tool(exec, home)).execute("3", {});
      expect(result.isError).toBe(true);
      expect(result.content[0]).toEqual({ type: "text", text: "anki-sync: 连不上 AnkiConnect\n" });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("退出码非 0 且什么都没打印时退回错误消息", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ error: new Error("spawn 失败") });
      const result = await (await tool(exec, home)).execute("4", { dryRun: true });
      expect(result.isError).toBe(true);
      expect(result.content[0]).toEqual({ type: "text", text: "spawn 失败" });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("把 XUEGEN_ANKI_URL 传进子进程环境", async () => {
    const home = homeWithVault(VAULT);
    const originalAnkiUrl = process.env.XUEGEN_ANKI_URL;
    process.env.XUEGEN_ANKI_URL = "http://127.0.0.1:19876";
    try {
      const exec = fakeExec({ stdout: "{}\n" });
      await (await tool(exec, home)).execute("env", {});
      expect(exec.calls[0]?.env.XUEGEN_ANKI_URL).toBe("http://127.0.0.1:19876");
      expect(exec.calls[0]?.args.slice(1)).toEqual(ankiPushArgs(VAULT, false));
    } finally {
      if (originalAnkiUrl === undefined) delete process.env.XUEGEN_ANKI_URL;
      else process.env.XUEGEN_ANKI_URL = originalAnkiUrl;
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("没有库时抛中文错，不跑脚本", async () => {
    const home = homeWithVault(null);
    try {
      const exec = fakeExec({ stdout: "不该出现" });
      await expect((await tool(exec, home)).execute("5", {})).rejects.toThrow(/读不到库的位置/);
      expect(exec.calls).toEqual([]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
