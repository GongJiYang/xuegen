import { isSessionRole, type SessionRole } from "../shared/protocol.js";
import { isOwnSessionPath } from "./session-file.js";

export const RESUME_SESSION_ENV = "XUEGEN_RESUME_SESSION";

export interface ResumeSession {
  sessionFile: string;
  role: SessionRole;
}

export function parseResumeSession(raw: string | undefined, home: string): ResumeSession | null {
  if (raw === undefined || raw.trim() === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const sessionFile = record.sessionFile;
  const role = record.role;
  if (typeof sessionFile !== "string" || !isSessionRole(role)) return null;
  if (!isOwnSessionPath(home, sessionFile)) return null;
  return { sessionFile, role };
}

export function takeResumeSession(env: NodeJS.ProcessEnv, home: string): ResumeSession | null {
  const raw = env[RESUME_SESSION_ENV];
  delete env[RESUME_SESSION_ENV];
  return parseResumeSession(raw, home);
}
