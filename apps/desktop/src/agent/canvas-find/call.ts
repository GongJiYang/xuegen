import type { CanvasFindRequest } from "../../shared/canvas-find.js";
import { readVaultRoot } from "../guard/facts.js";
import type { SideCallContext } from "../side-calls.js";
import { appendSideCallRun } from "../side-call-log.js";
import { canvasFindDeps } from "./io.js";
import { runCanvasFind } from "./run.js";

export async function canvasFindCall(
  request: CanvasFindRequest,
  ctx: SideCallContext,
): Promise<void> {
  const vault = readVaultRoot(ctx.home);
  if (vault === null) {
    ctx.post({
      type: "canvas-find-reply",
      requestId: request.requestId,
      ok: false,
      code: "failed",
      error: "还没有设置学习库",
    });
    return;
  }
  const started = Date.now();
  const reply = await runCanvasFind(request, canvasFindDeps(vault));
  appendSideCallRun({
    home: ctx.home,
    sessionId: ctx.session?.sessionId,
    model: ctx.session?.model,
    role: ctx.role,
    started,
    calls: 0,
    ok: reply.ok,
    ...(reply.ok ? {} : { error: reply.error }),
  });
  ctx.post(reply);
}
