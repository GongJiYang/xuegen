import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function readLearning(env = process.env) {
  try {
    const home = env.XUEGEN_HOME ? env.XUEGEN_HOME : join(homedir(), ".xuegen");
    const parsed = JSON.parse(readFileSync(join(home, "desktop.json"), "utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const learning = parsed.learning;
    if (typeof learning !== "object" || learning === null || Array.isArray(learning)) return {};
    return learning;
  } catch {
    return {};
  }
}
