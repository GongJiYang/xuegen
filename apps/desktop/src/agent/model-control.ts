import type { AgentSession } from "@earendil-works/pi-coding-agent";
import type { ModelListPayload, ThinkingLevel } from "../shared/protocol.js";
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

export function withModelFallback(payload: ModelListPayload, fallback: string | undefined): ModelListPayload {
  if (fallback === undefined || fallback === "" || payload.models.length === 0) return payload;
  return { ...payload, swapped: true };
}
