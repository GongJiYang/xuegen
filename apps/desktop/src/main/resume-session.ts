import type { AgentToHostMessage, SessionRole } from "../shared/protocol.js";

export interface ResumeSession {
  sessionFile?: string;
  role: SessionRole;
}

export function rememberResumeSession(
  previous: ResumeSession | null,
  message: AgentToHostMessage,
): ResumeSession | null {
  if (message.type !== "ready" && message.type !== "state") return previous;
  const { sessionFile, role } = message.state;
  return sessionFile === null ? { role } : { sessionFile, role };
}

export function resumeSessionEnv(session: ResumeSession | null): string | undefined {
  return session === null ? undefined : JSON.stringify(session);
}
