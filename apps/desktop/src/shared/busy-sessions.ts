export interface BusySessionsEvent {
  type: "busy-sessions";
  sessionFiles: string[];
}

export function isBusySessionsEvent(value: unknown): value is BusySessionsEvent {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { type?: unknown; sessionFiles?: unknown };
  if (candidate.type !== "busy-sessions") return false;
  return (
    Array.isArray(candidate.sessionFiles) &&
    candidate.sessionFiles.every((file) => typeof file === "string")
  );
}
