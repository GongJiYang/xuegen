/**
 * Bear message slots, split out of `slots.tsx` to keep that file within its
 * line cap (#196). Markup and class names only; text comes from core.
 */

import { useRef } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import type { AssistantMessageProps, UserMessageProps } from "../contract.js";
import { useUserText } from "../../core/content/use-user-text.js";
import { useMotion } from "../../core/motion/index.js";
import { retryDisplayOf } from "../../core/chat/retry-state.js";
import { splitActionMarker } from "../../core/chat/action-marker.js";
import { AnswerStatus } from "./answer-status.js";
import { AskCard } from "./ask-card.js";
import { EndCard } from "./end-card.js";
import { bearMotion } from "./motion.js";
import { useAskDisabled } from "../../core/lesson-canvas/ask-availability.js";

/** The one soft line an automatic retry leaves behind, or null when the error block applies. */
export function RetryLine({ message }: { message: ChatMessage }) {
  const display = retryDisplayOf(message);
  if (display.kind === "error" || display.kind === "hidden") return null;
  return (
    <div className="bear-message-retry" role={display.kind === "retrying" ? "status" : "note"}>
      <p>{display.text}</p>
    </div>
  );
}

/** True when the message carries a real error block (and therefore the status line). */
export function showsError(message: ChatMessage): boolean {
  return message.errorMessage !== undefined && retryDisplayOf(message).kind === "error";
}

export function UserMessage({ message, body, styleTag, actionLabel }: UserMessageProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const actionRef = useRef<HTMLDetailsElement | null>(null);
  useMotion(bearMotion, "appear", ref, [message.id]);
  useMotion(bearMotion, "appear", actionRef, [message.id]);
  const you = useUserText(body || message.markdown);
  if (splitActionMarker(message.markdown).action === "close-finish") {
    return <EndCard message={message} body={body} />;
  }
  if (actionLabel) {
    return (
      <details ref={actionRef} className="bear-you-action">
        <summary>{actionLabel}</summary>
        <div className="bear-you bear-you-action-body">{you}</div>
      </details>
    );
  }
  return (
    <div ref={ref} className="bear-you">
      {styleTag && <span className="bear-style-tag">{styleTag}</span>}
      {you}
    </div>
  );
}

export function AssistantMessage({
  message,
  onRetry, onRetract,
  nodes,
  streaming,
  renderContent,
  renderToolCall,
  ask,
}: AssistantMessageProps) {
  const disabled = useAskDisabled();
  const ref = useRef<HTMLElement | null>(null);
  useMotion(bearMotion, "appear", ref, [message.id]);
  return (
    <article ref={ref} className="bear-answer" data-streaming={streaming ? "" : undefined}>
      {message.toolCalls.map((call) => (
        <div key={call.toolCallId}>{renderToolCall(call)}</div>
      ))}
      {nodes.map((node, index) => (
        <div key={index}>{renderContent(node, streaming)}</div>
      ))}
      {message.errorMessage && <RetryLine message={message} />}
      {showsError(message) && <AnswerStatus raw={message.errorMessage ?? ""} provider={message.provider} hasText={nodes.length > 0} onRetry={onRetry} onRetract={onRetract} disabled={disabled} />}
      {ask && <AskCard slot={ask} />}
    </article>
  );
}
