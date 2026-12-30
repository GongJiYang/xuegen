import type { SessionRole } from "../../shared/protocol.js";
import { rulePaths, withinAny, type CanonFn, type Roots } from "./vault-paths.js";

export interface Taint {
  marked: string | null;
  commands: Map<string, string>;
}

export function createTaint(): Taint {
  return { marked: null, commands: new Map() };
}

export const TAINT_WRITE_TOOLS: ReadonlySet<string> = new Set([
  "write",
  "edit",
  "course_close",
  "course_plan",
  "cycle_open",
  "calendar_write",
  "anki_push",
]);

export function taintReason(source: string): string {
  return `这一轮读了外来资料（${source}），剩下的步骤只读、不写库。要写的内容先用 ask_user 请用户确认，用户确认后下一轮再写。`;
}

export function isPlanDraftWrite(
  role: SessionRole,
  toolName: string,
  input: Record<string, unknown>,
  roots: Roots,
  canon: CanonFn,
): boolean {
  if (role.kind !== "control") return false;
  if (toolName !== "write" && toolName !== "edit") return false;
  const path = input.path;
  if (typeof path !== "string" || path === "") return false;
  try {
    return withinAny(canon(path), rulePaths(roots, canon).planDrafts);
  } catch {
    return false;
  }
}
