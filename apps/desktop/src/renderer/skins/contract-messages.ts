/**
 * Message-slot props, split out of `contract.ts` so the main contract file can
 * stay within its line cap (#196).
 */

import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { ContentNode } from "../core/content/nodes.js";
import type { Activity } from "../core/chat/activity.js";
import type { AskCardSlot } from "../core/chat/ask-context.js";

export interface UserMessageProps {
  message: ChatMessage;
  /**
   * The message body with any leading `[风格：X]` marker removed.
   *
   * core strips the marker that {@link styleTag} carries, so a skin never shows
   * the raw prefix twice.
   */
  body: string;
  /**
   * The teaching-style label shown before the text, or null.
   *
   * core splits a leading `[风格：X]` marker off the echoed message and passes the
   * label here, so the transcript shows a tag instead of the raw prefix.
   */
  styleTag: string | null;
  /**
   * Set when the interface sent this message for the user (开课, 收课 …): a
   * one-line label such as 「开今天的课 · 离散数学（Epp, 5th ed）」. The skin
   * shows the label folded and reveals {@link body} only on demand.
   */
  actionLabel: string | null;
}

export interface AssistantMessageProps {
  message: ChatMessage;
  /** True when this block should show the thinking indicator. */
  thinking: boolean;
  /** What 学根 is doing in this block right now (思考 / 查资料 / 动手 / 写), or null. */
  activity: Activity | null;
  /** Copy the raw Markdown to the clipboard. */
  onCopy(): void;
  /** True for a moment after a successful copy. */
  copied: boolean;
  /** Resend the last user message (shown when the answer was stopped/failed). */
  onRetry(): void;
  /** 「撤回这句」 on a stopped answer; only the last answer gets one. */
  onRetract?: (() => void) | undefined;
  /** Classified content nodes of the message body. */
  nodes: ContentNode[];
  /** True while text is still streaming into this message. */
  streaming: boolean;
  /** Render one classified content node (the skin's ContentRenderers.Node). */
  renderContent(node: ContentNode, streaming: boolean): React.ReactNode;
  /** Render one tool-call card. */
  renderToolCall(call: ToolCallView): React.ReactNode;
  /** 「问你一下」 card under this answer (#196), or null. */
  ask?: AskCardSlot | null | undefined;
}
