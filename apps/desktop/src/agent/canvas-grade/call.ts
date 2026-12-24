import type { CanvasGradeRequest } from "../../shared/canvas-ask.js";
import { sessionComplete } from "../exercise-complete.js";
import { readVaultRoot } from "../guard/facts.js";
import type { SideCallContext } from "../side-calls.js";
import { appendSideCallRun } from "../side-call-log.js";
import { canvasGradeDeps } from "./io.js";
import { runCanvasGrade } from "./run.js";

export async function canvasGradeCall(request: CanvasGradeRequest, ctx: SideCallContext): Promise<void> {
  const fail = (error: string): void => {
    ctx.post({ type: "canvas-grade-reply", requestId: request.requestId, ok: false, error });
  };
  const session = ctx.session;
  if (!session) {
    fail("会话尚未就绪");
    return;
  }
  const vault = readVaultRoot(ctx.home);
  if (vault === null) {
    fail("还没有设置学习库");
    return;
  }
  const started = Date.now();
  let calls = 0;
  const complete = sessionComplete(session);
  const reply = await runCanvasGrade(
    request,
    canvasGradeDeps(session, vault, {
      complete: async (systemPrompt: string, user: string) => {
        calls += 1;
        return complete(systemPrompt, user);
      },
    }),
  );
  appendSideCallRun({
    home: ctx.home,
    sessionId: session.sessionId,
    model: session.model,
    role: ctx.role,
    started,
    calls,
    ok: reply.ok,
    ...(reply.ok ? {} : { error: reply.error }),
  });
  ctx.post(reply);
}
