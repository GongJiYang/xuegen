/**
 * `cycle_info`: read-only learning-cycle queries (#193 1/2).
 *
 * Why it exists: the model used to assemble `node skills/cycle-plan/cycle.mjs …`
 * by hand (36 calls in the last 10 days per the run log), hunting for the script
 * path and guessing the `--today` flag. This tool maps four read-only actions
 * to the script's argv, so the model only passes `action` and an optional `date`.
 * Writing a cycle (accept / preview) still runs the script through `bash`.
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

export interface CycleInfoToolOptions {
  /** Repository root, where `skills/` lives. */
  repo: string;
  /** `XUEGEN_HOME`; `wiki.json` inside it names the vault. */
  home: string;
  /** Injectable for tests: the child spawn. Defaults to `node:child_process`'s. */
  execFile?: RunExecFile;
}

const SCRIPT = join("skills", "cycle-plan", "cycle.mjs");
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ACTIONS = ["day", "week", "overview", "check"] as const;

type CycleAction = (typeof ACTIONS)[number];

function isAction(value: unknown): value is CycleAction {
  return typeof value === "string" && (ACTIONS as readonly string[]).includes(value);
}

/**
 * Map a tool call to the script's argv: `<action> <vault> [--date <date>]
 * [--today today] --json`.
 *
 * `day` / `week` / `overview` ask the script to project dates forward in memory
 * (`--today today`), matching what opening a course would do; `check` takes no
 * date and no projection. Missing or malformed parameters throw in Chinese.
 */
export function cycleInfoArgs(
  params: { action?: string | undefined; date?: string | undefined },
  vault: string,
): string[] {
  if (!isAction(params.action)) {
    throw new Error("cycle_info 缺少 action：可选 day / week / overview / check。");
  }
  if (params.action === "check") {
    if (params.date !== undefined) {
      throw new Error("cycle_info 的 check 不收 date：一致性检查看整份周期，不给日期。");
    }
    return ["check", vault, "--json"];
  }
  const dateArgs: string[] = [];
  if (params.date !== undefined) {
    if (typeof params.date !== "string" || !DATE_RE.test(params.date)) {
      throw new Error("cycle_info 的 date 格式不对：要 YYYY-MM-DD，如 2026-11-17。");
    }
    dateArgs.push("--date", params.date);
  }
  return [params.action, vault, ...dateArgs, "--today", "today", "--json"];
}

/**
 * The extension factory. Registered in `session.ts`; the guard lets every role
 * call it.
 */
export function createCycleInfoExtension(options: CycleInfoToolOptions): ExtensionFactory {
  const exec: RunExecFile = options.execFile ?? execFile;
  return async (pi) => {
    const { Type } = await import("typebox");
    pi.registerTool({
      name: "cycle_info",
      label: "周期查询",
      description:
        "查学习周期（只读）：day 某天上什么课、week 某周安排、overview 周期总览（科目、周模板、各科上课星期、结束日）、check 周期一致性检查。日期按主课顺延推算的实际日期。代替 bash 跑 cycle.mjs。",
      parameters: Type.Object({
        action: Type.Union(
          [Type.Literal("day"), Type.Literal("week"), Type.Literal("overview"), Type.Literal("check")],
          { description: "要查什么：day / week / overview / check" },
        ),
        date: Type.Optional(Type.String({ description: "日期 YYYY-MM-DD；check 不收" })),
      }),
      async execute(_toolCallId, params): Promise<AgentToolResult<undefined>> {
        const vault = readVaultRoot(options.home);
        if (vault === null) {
          throw new Error("读不到库的位置（wiki.json 缺失或没有 root）；先选好库再查周期。");
        }
        const args = cycleInfoArgs(params, vault);
        const { ok, stdout, stderr, message } = await runScript(exec, options.repo, SCRIPT, args);
        const text = stdout || stderr || message;
        return ok
          ? { content: [{ type: "text", text }], details: undefined }
          : { content: [{ type: "text", text }], details: undefined, isError: true };
      },
    });
  };
}
