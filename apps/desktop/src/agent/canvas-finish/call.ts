import type { CanvasFinishReply, CanvasFinishRequest } from "../../shared/canvas-finish.js";
import { repoRoot, resolveWorkspace } from "../environment.js";
import { readVaultRoot } from "../guard/facts.js";
import type { SideCallContext } from "../side-calls.js";
import { canvasFinishDeps } from "./io.js";
import { cleanReason } from "./reason.js";
import { runCanvasFinish } from "./run.js";

export async function canvasFinishCall(
  request: CanvasFinishRequest,
  ctx: SideCallContext,
): Promise<void> {
  const vault = readVaultRoot(ctx.home);
  if (vault === null) {
    ctx.post({
      type: "canvas-finish-reply",
      requestId: request.requestId,
      ok: false,
      error: "还没有设置学习库",
    });
    return;
  }
  const deps = canvasFinishDeps({
    home: ctx.home,
    vault,
    cwd: resolveWorkspace(),
    repo: repoRoot,
  });
  let reply: CanvasFinishReply;
  try {
    reply = await runCanvasFinish(request, deps);
  } catch (error) {
    const reason = cleanReason(error instanceof Error ? error.message : String(error));
    reply = {
      type: "canvas-finish-reply",
      requestId: request.requestId,
      ok: false,
      error: reason === "" ? "学根停下了，但记录还没写好" : reason,
    };
  }
  ctx.post(reply);
}
