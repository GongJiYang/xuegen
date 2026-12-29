/**
 * One standalone model call on the session's model and auth. Used by the answer
 * panel (grading / hint / follow-up), which must never become part of the
 * conversation transcript.
 */

import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { completeSimple } from "@earendil-works/pi-ai/compat";

export interface CompleteOptions {
  reasoning?: "low";
  maxTokens?: number;
}

const ERROR_LINE_MAX = 200;

function redactSecrets(text: string): string {
  return text
    .replace(/Bearer\s+\S+/gi, "Bearer [已隐藏]")
    .replace(/\bsk-[A-Za-z0-9._-]+/gi, "[已隐藏]");
}

function modelErrorLine(message: string | undefined): string {
  const first = (message ?? "").split(/\r?\n/, 1)[0]?.trim() ?? "";
  const redacted = redactSecrets(first);
  return [...redacted].slice(0, ERROR_LINE_MAX).join("");
}

export function modelComplete(
  session: AgentSession,
  model: NonNullable<AgentSession["model"]> | undefined,
  options?: CompleteOptions,
): (systemPrompt: string, user: string) => Promise<string> {
  return async (systemPrompt, user) => {
    if (!model) throw new Error("没有可用模型");
    const auth = await session.modelRuntime.getAuth(model);
    const requestModel = auth?.auth.baseUrl ? { ...model, baseUrl: auth.auth.baseUrl } : model;
    // Pi drops null header values before sending (agent-session.ts's
    // withoutDeletedHeaders); do the same or the provider sees a null header.
    const headers = auth?.auth.headers
      ? Object.fromEntries(Object.entries(auth.auth.headers).filter(([, value]) => value !== null))
      : undefined;
    const result = await completeSimple(
      requestModel,
      {
        systemPrompt,
        messages: [{ role: "user", content: [{ type: "text", text: user }], timestamp: Date.now() }],
      },
      {
        maxTokens: options?.maxTokens ?? 4096,
        ...(options?.reasoning !== undefined && model.reasoning === true
          ? { reasoning: options.reasoning }
          : {}),
        ...(auth?.auth.apiKey !== undefined ? { apiKey: auth.auth.apiKey } : {}),
        ...(headers !== undefined ? { headers } : {}),
      },
    );
    if (result.stopReason === "error") {
      const line = modelErrorLine(result.errorMessage);
      throw new Error(line === "" ? "模型返回错误" : line);
    }
    return result.content
      .filter((block) => block.type === "text")
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("");
  };
}

/** Answer-panel completion on the session's model, outside the conversation. */
export function sessionComplete(
  session: AgentSession,
  options?: CompleteOptions,
): (systemPrompt: string, user: string) => Promise<string> {
  return modelComplete(session, session.model, options);
}
