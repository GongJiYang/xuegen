import { createXuegenSession, type XuegenSessionBundle } from "./session.js";
import { takeResumeSession } from "./resume-session.js";

type CreateSession = typeof createXuegenSession;

export async function startAgentSession(
  env: NodeJS.ProcessEnv,
  home: string,
  create: CreateSession = createXuegenSession,
): Promise<XuegenSessionBundle> {
  const resume = takeResumeSession(env, home);
  if (resume === null) return create({ continueRecent: true });
  try {
    return await create({ continueRecent: false, sessionFile: resume.sessionFile, role: resume.role });
  } catch (error) {
    console.error("[agent] 恢复上次会话失败，改接最近的会话:", error);
    return create({ continueRecent: true });
  }
}
