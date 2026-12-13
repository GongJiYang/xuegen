import { execFile } from "node:child_process";
import { join } from "node:path";
import type { AgentToolResult, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import { readVaultRoot } from "../guard/facts.js";
import { runScript, type RunExecFile } from "./run-script.js";

export interface CardsInfoToolOptions {
  repo: string;
  home: string;
  execFile?: RunExecFile;
}

const SCRIPT = join("skills", "wiki-save", "flashcards.mjs");

export function cardsInfoArgs(vault: string): string[] {
  return ["stats", vault, "--json"];
}

export function createCardsInfoExtension(options: CardsInfoToolOptions): ExtensionFactory {
  const exec: RunExecFile = options.execFile ?? execFile;
  return async (pi) => {
    const { Type } = await import("typebox");
    pi.registerTool({
      name: "cards_info",
      label: "卡片统计",
      description:
        "查卡片（只读）：总数、待同步到 Anki 的张数、各牌组、待制卡摘录。代替 bash 跑 flashcards.mjs stats。",
      parameters: Type.Object({}),
      async execute(_toolCallId, _params): Promise<AgentToolResult<undefined>> {
        const vault = readVaultRoot(options.home);
        if (vault === null) {
          throw new Error("读不到库的位置（wiki.json 缺失或没有 root）；先选好库再查卡片。");
        }
        const args = cardsInfoArgs(vault);
        const { ok, stdout, stderr, message } = await runScript(exec, options.repo, SCRIPT, args);
        const text = stdout || stderr || message;
        return ok
          ? { content: [{ type: "text", text }], details: undefined }
          : { content: [{ type: "text", text }], details: undefined, isError: true };
      },
    });
  };
}
