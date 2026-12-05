import type { RoutineRequest } from "../../shared/routine.js";
import { assertNever } from "../../shared/protocol.js";

/**
 * 每日必做请求 → `routine.mjs` 调用。日期由 renderer 传入（`--date`），脚本自己不补今天。
 */
export function routineCall(
  vault: string,
  request: RoutineRequest,
): { script: string; args: string[] } {
  const ROUTINE = "routine/routine.mjs";
  if (request.kind === "routine.list") {
    return { script: ROUTINE, args: ["list", vault, "--date", request.date, "--json"] };
  }
  const { op, name, date } = request;
  const tail = ["--date", date, "--json"];
  switch (op) {
    case "add": {
      const days = request.days === undefined ? [] : ["--days", request.days.join("")];
      return { script: ROUTINE, args: ["add", vault, "--name", name, ...days, ...tail] };
    }
    case "rename":
      return { script: ROUTINE, args: ["rename", vault, "--name", name, "--to", request.to ?? "", ...tail] };
    case "days":
      return {
        script: ROUTINE,
        args: ["days", vault, "--name", name, "--set", (request.days ?? []).join(""), ...tail],
      };
    case "move":
      return {
        script: ROUTINE,
        args: ["move", vault, "--name", name, "--to", String(request.index ?? 0), ...tail],
      };
    case "remove":
      return { script: ROUTINE, args: ["remove", vault, "--name", name, ...tail] };
    case "check":
    case "uncheck":
      return { script: ROUTINE, args: [op, vault, "--name", name, ...tail] };
    default:
      return assertNever(op);
  }
}
