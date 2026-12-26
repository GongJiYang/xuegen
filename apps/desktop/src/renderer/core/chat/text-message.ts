import type { ChatMessage } from "@shared/protocol.js";

export function textMessage(baseId: string, markdown: string, existing: readonly ChatMessage[]): ChatMessage {
  const ids = new Set(existing.map((message) => message.id));
  let id = baseId;
  let suffix = 1;
  while (ids.has(id)) {
    id = `${baseId}-${suffix}`;
    suffix += 1;
  }
  return { id, role: "assistant", markdown, streaming: false, toolCalls: [] };
}
