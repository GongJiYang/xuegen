import type { ToolActivityProps } from "../contract.js";

export function statusKey(status: ToolActivityProps["call"]["status"]): "statusRunning" | "statusSuccess" | "statusError" {
  switch (status) {
    case "running":
      return "statusRunning";
    case "error":
      return "statusError";
    default:
      return "statusSuccess";
  }
}
