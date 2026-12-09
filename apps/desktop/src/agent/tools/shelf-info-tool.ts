/**
 * `shelf_info`: read-only bookshelf queries (#193 1/2).
 *
 * Why it exists: the model used to assemble `node skills/reading/bookshelf.mjs
 * today/list/week …` by hand (17 calls in the last 10 days per the run log),
 * hunting for the script path and guessing the date flag. This tool maps three
 * read-only actions to the script's argv, so the model only passes `action` and
 * an optional `date`. Writing progress (done / after / extract …) still runs the
 * script through `bash` for now.
 *
 * All three actions inject the date with `--today`, the flag `bookshelf.mjs`
 * uses for `today`, `list` and `week` alike (see its usage block).
 *
 * Who may call it: every role — it only reads (`guard/roles.ts`).
 *
 * Pi values stay behind a dynamic import: `session.ts` applies the environment
 * isolation before Pi loads, so `Type` is fetched inside the factory.
 */

import { execFile } from "node:child_process";
import { join } from "node:path";
import type { AgentToolResult, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import { readVaultRoot } from "../guard/facts.js";
import { runScript, type RunExecFile } from "./run-script.js";

export interface ShelfInfoToolOptions {
  /** Repository root, where `skills/` lives. */
  repo: string;
  /** `XUEGEN_HOME`; `wiki.json` inside it names the vault. */
  home: string;
  /** Injectable for tests: the child spawn. Defaults to `node:child_process`'s. */
  execFile?: RunExecFile;
}

const SCRIPT = join("skills", "reading", "bookshelf.mjs");
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ACTIONS = ["today", "list", "week"] as const;

type ShelfAction = (typeof ACTIONS)[number];

function isAction(value: unknown): value is ShelfAction {
  return typeof value === "string" && (ACTIONS as readonly string[]).includes(value);
}

/**
 * Map a tool call to the script's argv: `<action> <vault> [--today <date>] --json`.
 *
 * Missing or malformed parameters throw in Chinese; a date that passes the shape
 * check but is impossible (`2026-02-30`) is refused by the script itself.
 */
export function shelfInfoArgs(
  params: { action?: string | undefined; date?: string | undefined },
  vault: string,
): string[] {
  if (!isAction(params.action)) {
    throw new Error("shelf_info 缺少 action：可选 today / list / week。");
  }
  const dateArgs: string[] = [];
  if (params.date !== undefined) {
    if (typeof params.date !== "string" || !DATE_RE.test(params.date)) {
      throw new Error("shelf_info 的 date 格式不对：要 YYYY-MM-DD，如 2026-11-17。");
    }
    dateArgs.push("--today", params.date);
  }
  return [params.action, vault, ...dateArgs, "--json"];
}

/**
 * The extension factory. Registered in `session.ts`; the guard lets every role
 * call it.
 */
export function createShelfInfoExtension(options: ShelfInfoToolOptions): ExtensionFactory {
  const exec: RunExecFile = options.execFile ?? execFile;
  return async (pi) => {
    const { Type } = await import("typebox");
    pi.registerTool({
      name: "shelf_info",
      label: "书房查询",
      description:
        "查书房（只读）：today 今天各本书读哪段、list 书单与读法、week 这周每天读多少页。代替 bash 跑 bookshelf.mjs。",
      parameters: Type.Object({
        action: Type.Union([Type.Literal("today"), Type.Literal("list"), Type.Literal("week")], {
          description: "要查什么：today / list / week",
        }),
        date: Type.Optional(Type.String({ description: "日期 YYYY-MM-DD，默认今天" })),
      }),
      async execute(_toolCallId, params): Promise<AgentToolResult<undefined>> {
        const vault = readVaultRoot(options.home);
        if (vault === null) {
          throw new Error("读不到库的位置（wiki.json 缺失或没有 root）；先选好库再查书房。");
        }
        const args = shelfInfoArgs(params, vault);
        const { ok, stdout, stderr, message } = await runScript(exec, options.repo, SCRIPT, args);
        const text = stdout || stderr || message;
        return ok
          ? { content: [{ type: "text", text }], details: undefined }
          : { content: [{ type: "text", text }], details: undefined, isError: true };
      },
    });
  };
}
