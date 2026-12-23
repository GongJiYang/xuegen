import type { RunExecFile } from "../tools/run-script.js";

export const COMMAND_TIMEOUT_MS = 60_000;
export const COMMAND_MAX_BUFFER = 16 * 1024 * 1024;

export interface CommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: string | null;
  message: string;
}

export function runCommand(
  exec: RunExecFile,
  file: string,
  args: readonly string[],
): Promise<CommandResult> {
  return new Promise((resolvePromise) => {
    exec(
      file,
      args,
      {
        env: process.env,
        timeout: COMMAND_TIMEOUT_MS,
        maxBuffer: COMMAND_MAX_BUFFER,
      },
      (error, stdout, stderr) => {
        const rawCode = error === null ? null : ((error as NodeJS.ErrnoException).code ?? null);
        const code = rawCode ?? (error !== null && /ENOENT/.test(error.message) ? "ENOENT" : null);
        resolvePromise({
          ok: error === null,
          stdout,
          stderr,
          code,
          message: error?.message ?? "",
        });
      },
    );
  });
}

export function commandFailure(result: CommandResult): string {
  return result.stderr.trim() || result.stdout.trim() || result.message || "命令没有输出";
}

export async function runPoppler(
  exec: RunExecFile,
  file: string,
  args: readonly string[],
): Promise<CommandResult> {
  const result = await runCommand(exec, file, args);
  if (result.code === "ENOENT") {
    throw new Error("没装 poppler（brew install poppler），拆不了 PDF");
  }
  return result;
}
