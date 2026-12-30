import type { ChatMessage } from "@shared/protocol.js";
import { splitActionMarker } from "./action-marker.js";

export function isCanvasCardsSession(messages: readonly ChatMessage[]): boolean {
  const first = messages.find((message) => message.role === "user");
  if (first === undefined) return false;
  const marker = splitActionMarker(first.markdown);
  return marker.action === "cards" && marker.slug !== null;
}
