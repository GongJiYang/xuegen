export interface SessionTrashEntry {
  file: string;
  title: string;
  trashedAt: string;
  daysLeft: number;
}

export type SessionTrashRequest =
  | { kind: "sessions.trash"; file: string }
  | { kind: "sessions.trashList"; current: string }
  | { kind: "sessions.restore"; file: string };

export interface SessionTrashResponseMap {
  "sessions.trash": { file: string };
  "sessions.trashList": SessionTrashEntry[];
  "sessions.restore": { file: string };
}

export function isSessionTrashFile(value: unknown): value is string {
  if (typeof value !== "string" || !value.endsWith(".jsonl")) return false;
  return value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value);
}

export function isSessionTrashRequest(value: Record<string, unknown>): boolean {
  switch (value.kind) {
    case "sessions.trash":
    case "sessions.restore":
      return isSessionTrashFile(value.file);
    case "sessions.trashList":
      return typeof value.current === "string" && value.current.endsWith(".jsonl");
    default:
      return false;
  }
}
