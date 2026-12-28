import type { AgentSession } from "@earendil-works/pi-coding-agent";
import type { ModelInfo, ModelListPayload, ThinkingLevel } from "../shared/protocol.js";
import { toModelInfo } from "./event-mapper.js";
import { findModel, listAvailableModels } from "./session.js";

export interface DefaultModelRef {
  provider: string;
  id: string;
}

export interface SessionEntry {
  session: AgentSession;
}

export function pickModelForSession(
  models: readonly ModelInfo[],
  defaultModel: DefaultModelRef | null,
): ModelInfo | null {
  if (models.length === 0) return null;
  const preferred =
    defaultModel === null
      ? undefined
      : models.find(
          (model) => model.provider === defaultModel.provider && model.id === defaultModel.id,
        );
  return preferred ?? models[0] ?? null;
}

export function defaultModelOf(session: AgentSession | null): DefaultModelRef | null {
  if (session === null) return null;
  const provider = session.settingsManager.getDefaultProvider();
  const id = session.settingsManager.getDefaultModel();
  if (provider === undefined || id === undefined) return null;
  return { provider, id };
}

export async function fillMissingModels(
  entries: readonly SessionEntry[],
  models: readonly ModelInfo[],
  defaultModel: DefaultModelRef | null,
): Promise<void> {
  const choice = pickModelForSession(models, defaultModel);
  if (choice === null) return;
  for (const entry of entries) {
    const { session } = entry;
    if (session.isStreaming) continue;
    if (toModelInfo(session.model) !== null) continue;
    const model = await findModel(session, choice.provider, choice.id);
    if (model === undefined) continue;
    await session.setModel(model, { persist: false });
  }
}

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
