import { execFile } from "node:child_process";
import { join } from "node:path";
import type { AgentToolResult, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import { readVaultRoot } from "../guard/facts.js";
import { runScript, type RunExecFile } from "./run-script.js";

export interface AnkiPushToolOptions {
  repo: string;
  home: string;
  execFile?: RunExecFile;
}

const SCRIPT = join("skills", "wiki-save", "anki-sync.mjs");

export function ankiPushArgs(vault: string, dryRun: boolean): string[] {
  const dryRunArgs = dryRun ? ["--dry-run"] : [];
  return ["push", vault, ...dryRunArgs, "--json"];
}

export function createAnkiPushExtension(options: AnkiPushToolOptions): ExtensionFactory {
  const exec: RunExecFile = options.execFile ?? execFile;
  return async (pi) => {
    const { Type } = await import("typebox");
    pi.registerTool({
      name: "anki_push",
      label: "同步到 Anki",
      description:
        "把卡片页里的新卡同步到 Anki（经 AnkiConnect）。Anki 没开会失败，告诉用户打开 Anki 再同步。代替 bash 跑 anki-sync.mjs push。",
      parameters: Type.Object({
        dryRun: Type.Optional(Type.Boolean({ description: "只预演、不写入 Anki，默认 false" })),
      }),
      async execute(_toolCallId, params): Promise<AgentToolResult<undefined>> {
        const vault = readVaultRoot(options.home);
        if (vault === null) {
          throw new Error("读不到库的位置（wiki.json 缺失或没有 root）；先选好库再同步 Anki。");
        }
        const args = ankiPushArgs(vault, params.dryRun === true);
        const { ok, stdout, stderr, message } = await runScript(exec, options.repo, SCRIPT, args);
        const text = stdout || stderr || message;
        return ok
          ? { content: [{ type: "text", text }], details: undefined }
          : { content: [{ type: "text", text }], details: undefined, isError: true };
      },
    });
  };
}
