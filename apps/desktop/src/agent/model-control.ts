import type { AgentSession } from "@earendil-works/pi-coding-agent";
import type { ModelInfo, ModelListPayload, ThinkingLevel } from "../shared/protocol.js";
import { findModel, listAvailableModels } from "./session.js";

export async function applyModel(
  session: AgentSession,
  provider: string,
  id: string,
): Promise<string | null> {
  const model = await findModel(session, provider, id);
  if (!model) return `找不到模型 ${provider}/${id}`;
  await session.setModel(model, { persist: true });
  return null;
}

export async function modelsFor(session: AgentSession): Promise<ModelListPayload> {
  const { models, reason } = await listAvailableModels(session);
  return reason === undefined ? { models } : { models, reason };
}

export function applyThinkingLevel(session: AgentSession | null, level: ThinkingLevel): boolean {
  if (!session) return false;
  session.setThinkingLevel(level, { persist: true });
  return true;
}

export function modelErrors(models: ModelInfo[], fallback: string | undefined): string[] {
  const errors: string[] = [];
  if (fallback) errors.push(`会话以不同模型恢复：${fallback}`);
  if (models.length === 0) errors.push("未登录或无可用模型。请先在终端运行 xuegen 并执行 /login。");
  return errors;
}
