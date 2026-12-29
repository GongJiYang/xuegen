import type { CanvasReviewRequest } from "../../shared/canvas-review.js";
import { modelComplete, sessionComplete } from "../exercise-complete.js";
import { readVaultRoot } from "../guard/facts.js";
import type { SideCallContext } from "../side-calls.js";
import { appendSideCallRun } from "../side-call-log.js";
import { pickReviewModel, readReviewModel } from "../lesson-review-model.js";
import type { ReviewModelInfo } from "../lesson-review-core.js";
import { findModel, listAvailableModels } from "../session.js";
import { canvasReviewDeps } from "./io.js";
import { runCanvasReview } from "./run.js";

export async function canvasReviewCall(request: CanvasReviewRequest, ctx: SideCallContext): Promise<void> {
  const fail = (error: string): void => {
    ctx.post({ type: "canvas-review-reply", requestId: request.requestId, ok: false, error });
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
  let reviewModel: ReviewModelInfo = { id: "", same: false };
  let completeReview: (systemPrompt: string, user: string) => Promise<string> = async () => {
    throw new Error("没有可用的审核模型");
  };
  if (request.action !== "keep") {
    try {
      const { models } = await listAvailableModels(session);
      const picked = pickReviewModel(models, session.model, readReviewModel(ctx.home));
      if (picked === null) {
        fail("没有可用的审核模型");
        return;
      }
      const model = findModel(session, picked.provider, picked.id);
      if (model === undefined) {
        fail(`找不到审核模型 ${picked.provider}/${picked.id}`);
        return;
      }
      reviewModel = { id: picked.id, same: picked.same };
      const base = modelComplete(session, model);
      completeReview = async (systemPrompt: string, user: string) => {
        calls += 1;
        return base(systemPrompt, user);
      };
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
      return;
    }
  }
  const teachBase = sessionComplete(session);
  const completeTeach = async (systemPrompt: string, user: string): Promise<string> => {
    calls += 1;
    return teachBase(systemPrompt, user);
  };
  const reply = await runCanvasReview(
    request,
    canvasReviewDeps(session, vault, ctx.home, {
      completeReview,
      completeTeach,
      reviewModel,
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
