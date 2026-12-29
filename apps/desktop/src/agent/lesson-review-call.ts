import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { modelComplete } from "./exercise-complete.js";
import { pickReviewModel, readReviewModel } from "./lesson-review-model.js";
import { findModel, listAvailableModels } from "./session.js";

export interface ReviewModelCaller {
  model: { id: string; same: boolean };
  complete(systemPrompt: string, user: string): Promise<string>;
}

export type ReviewCallerResult =
  | { ok: true; caller: ReviewModelCaller }
  | { ok: false; error: string };

const failedModels = new Set<string>();

export function resetReviewModelFailures(): void {
  failedModels.clear();
}

function modelKey(model: { provider?: string; id: string }): string {
  return `${model.provider ?? ""}/${model.id}`;
}

function sameTeachingModel(session: AgentSession): { id: string; same: boolean } | null {
  const model = session.model;
  if (model === null || model === undefined) return null;
  return { id: model.id, same: true };
}

export async function prepareLessonReviewCall(
  session: AgentSession,
  home: string,
): Promise<ReviewCallerResult> {
  const { models } = await listAvailableModels(session);
  const picked = pickReviewModel(models, session.model ?? undefined, readReviewModel(home));
  if (picked === null) return { ok: false, error: "没有可用的审核模型" };
  const teaching = sameTeachingModel(session);
  const failed = failedModels;
  if (failed.has(modelKey(picked))) {
    if (teaching === null) return { ok: false, error: "没有可用的审核模型" };
    const teachingModel = session.model ?? undefined;
    const complete = modelComplete(session, teachingModel);
    return { ok: true, caller: { model: teaching, complete: (system, user) => complete(system, user) } };
  }
  const model = findModel(session, picked.provider, picked.id);
  if (model === undefined) {
    return { ok: false, error: `找不到审核模型 ${picked.provider}/${picked.id}` };
  }
  const primaryComplete = modelComplete(session, model);
  const caller: ReviewModelCaller = {
    model: { id: picked.id, same: picked.same },
    complete: primaryComplete,
  };
  if (picked.same || teaching === null) {
    caller.complete = async (systemPrompt, user) => {
      try {
        return await primaryComplete(systemPrompt, user);
      } catch (error) {
        failed.add(modelKey(picked));
        throw error;
      }
    };
    return { ok: true, caller };
  }
  const teachingModel = session.model ?? undefined;
  const teachingComplete = modelComplete(session, teachingModel);
  let usingTeaching = false;
  caller.complete = async (systemPrompt, user) => {
    if (usingTeaching) {
      try {
        return await teachingComplete(systemPrompt, user);
      } catch (error) {
        failed.add(modelKey(picked));
        if (session.model !== null && session.model !== undefined) {
          failed.add(modelKey(session.model));
        }
        throw error;
      }
    }
    try {
      return await primaryComplete(systemPrompt, user);
    } catch {
      failed.add(modelKey(picked));
      usingTeaching = true;
      caller.model.id = teaching.id;
      caller.model.same = true;
      try {
        return await teachingComplete(systemPrompt, user);
      } catch (error) {
        failed.add(modelKey(picked));
        if (session.model !== null && session.model !== undefined) {
          failed.add(modelKey(session.model));
        }
        throw error;
      }
    }
  };
  return { ok: true, caller };
}
