/**
 * Skin-agnostic glue that renders a message through a skin's slots.
 *
 * A skin's `Thread` receives a `renderMessage` callback; this module implements
 * it. It is the only place that knows how a `ChatMessage` maps onto the
 * UserMessage/AssistantMessage/ToolActivity slots, so every skin gets the same
 * wiring and only changes the markup. Content is classified once here via the
 * core pipeline and handed to the skin's content renderers.
 */

import { useContext, useMemo, useState, type ReactNode } from "react";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import { parseContent } from "../content/parse-content.js";
import { activityOf } from "./activity.js";
import { askCardOf } from "./ask.js";
import { AskContext } from "./ask-context.js";
import { actionLabel, legacyCommandLabel } from "./action-marker.js";
import { readUserMessage, type UserMessage } from "./user-message.js";
import { useSmoothText } from "./use-smooth-text.js";
import { domainQuestion } from "../board/domain.js";
import { bookQuestion } from "../shelf-book/book.js";
import type { ContentNode } from "../content/nodes.js";
import { ContentActionsContext } from "../content/actions.js";
import { TermIndexContext, TermPlanContext, TermScopeContext, type TermMark } from "../terms/context.js";
import { scopedTermIndex } from "../terms/answer-subjects.js";
import { planTerms } from "../terms/mark-terms.js";
import type { QuestionStatus } from "../exercise/answer-state.js";
import type { ContentRenderers, SkinSlots } from "../../skins/contract.js";

interface MessageRendererProps {
  slots: SkinSlots;
  content: ContentRenderers;
  message: ChatMessage;
  thinking: boolean;
  /** Resend the last user message; shown on the answer's 重试 button. */
  onRetry: () => void;
  /** 「撤回这句」 on the last stopped answer; absent on every other message. */
  onRetract?: (() => void) | undefined;
  /** The status of question `index` in this message's answer panel. */
  exerciseStatus(index: number): QuestionStatus;
  /** Open the answer panel with the cursor on question `index`. */
  onExerciseOpen(index: number): void;
  onPrompt?: ((text: string) => void) | null;
  readOnly?: boolean;
  sessionFile?: string | null;
  lastAnswer?: boolean;
  onTrashed?: (() => void) | undefined;
}

/** Render one message using the active skin's slots. */
export function MessageRenderer({
  slots,
  content,
  message,
  thinking,
  onRetry,
  onRetract,
  exerciseStatus,
  onExerciseOpen,
  onPrompt,
  readOnly,
  sessionFile,
  lastAnswer,
  onTrashed,
}: MessageRendererProps): ReactNode {
  // An assistant answer still arriving — or still catching up after it stopped —
  // is revealed at a steady rate; every other message (and a finished answer that
  // has caught up) shows its full text immediately. The hook is called before the
  // user-message early return so hook order stays stable.
  const answering = message.role === "assistant";
  const revealed = useSmoothText(message.markdown, answering && message.streaming === true);
  const revealing = answering && !revealed.done;
  const nodes = useMemo(
    () => (revealing ? parseContent(revealed.text, { streaming: true }) : parseContent(message.markdown)),
    [revealing, revealed.text, message.markdown],
  );
  const [copied, setCopied] = useState(false);
  const article =
    lastAnswer === true && sessionFile !== undefined && sessionFile !== null && onTrashed !== undefined
      ? { file: sessionFile, onTrashed }
      : null;
  const contentActions =
    onPrompt === undefined || onPrompt === null
      ? null
      : { send: onPrompt, readOnly: readOnly === true, article };

  // Which terms each markable block of this answer may mark. Only assistant
  // prose and non-question callouts are considered; questions are Exercises and
  // user messages are never marked.
  const sessionIndex = useContext(TermIndexContext);
  const termScope = useContext(TermScopeContext);
  const askScope = useContext(AskContext);
  const termPlan = useMemo(() => {
    if (message.role !== "assistant") return null;
    const blocks: { node: ContentNode; text: string }[] = [];
    for (const node of nodes) {
      if (node.kind === "markdown") {
        blocks.push({ node, text: node.markdown });
      } else if (node.kind === "callout" && node.calloutType !== "question") {
        blocks.push({ node, text: node.body });
      }
    }
    const index = scopedTermIndex(
      sessionIndex,
      termScope,
      blocks.map((block) => block.text).join("\n\n"),
    );
    if (index === null) return null;
    const sets = planTerms(
      blocks.map((block) => block.text),
      index,
    );
    const plan = new Map<ContentNode, TermMark>();
    blocks.forEach((block, position) => {
      const keys = sets[position];
      if (keys !== undefined && keys.size > 0) plan.set(block.node, { keys, index });
    });
    return plan;
  }, [message.role, nodes, sessionIndex, termScope]);

  const askIndex = askScope === null ? -1 : askScope.messages.findIndex((entry) => entry.id === message.id);
  const askCard = askScope !== null && askIndex >= 0 ? askCardOf(askScope.messages, askIndex) : null;
  const ask =
    askScope !== null && askCard !== null ? { card: askCard, onPick: askScope.answer, onSend: askScope.send } : null;

  const onCopy = (): void => {
    void copyMarkdown(message.markdown, () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  const renderContent = (node: ContentNode, streaming: boolean): ReactNode => (
    <content.Node node={node} streaming={streaming} />
  );

  const renderToolCall = (call: ToolCallView): ReactNode => <slots.ToolActivity call={call} />;

  // A `question` callout is a first-class Exercise, not generic content: route it
  // to the Exercise slot so a skin can present it as a graded prompt. Questions
  // are numbered within the message (1-based) so the banner and the hint/skip
  // prompts name the same one. The numbers are precomputed (not counted during
  // render) so the render callback stays pure.
  const questionIndexes = useMemo(() => {
    const indexes = new Map<ContentNode, number>();
    let next = 0;
    for (const node of nodes) {
      if (node.kind === "callout" && node.calloutType === "question") {
        next += 1;
        indexes.set(node, next);
      }
    }
    return indexes;
  }, [nodes]);

  const renderNode = (node: ContentNode, streaming: boolean): ReactNode => {
    if (node.kind === "callout" && node.calloutType === "question") {
      const index = questionIndexes.get(node) ?? 1;
      return (
        <slots.Exercise
          title={node.title}
          body={node.body}
          nodes={parseContent(node.body)}
          renderContent={(inner) => <content.Node node={inner} />}
          index={index}
          status={exerciseStatus(index)}
          onOpen={() => onExerciseOpen(index)}
        />
      );
    }
    return renderContent(node, streaming);
  };

  if (message.role === "user") {
    const parsed = readUserMessage(message.markdown);
    const userBubble = (parts: UserMessage, tag: string | null): ReactNode => {
      const asked =
        parts.action === "domain"
          ? domainQuestion(parts.body, parts.slug, parts.courseTitle)
          : parts.action === "book"
            ? bookQuestion(parts.body, parts.slug, parts.courseTitle)
            : null;
      const label =
        asked !== null
          ? null
          : parts.action
            ? actionLabel(parts.action, parts.courseTitle)
            : legacyCommandLabel(parts.body);
      return <slots.UserMessage message={message} body={asked ?? parts.body} styleTag={tag} actionLabel={label} />;
    };
    if (parsed.preface !== null) {
      return (
        <>
          {userBubble(readUserMessage(parsed.preface), null)}
          {userBubble(parsed, parsed.styleTag)}
        </>
      );
    }
    return userBubble(parsed, parsed.styleTag);
  }

  return (
    <ContentActionsContext.Provider value={contentActions}>
    <TermPlanContext.Provider value={termPlan}>
      <slots.AssistantMessage
        message={message}
        thinking={thinking}
        activity={activityOf(message, thinking)}
        onCopy={onCopy}
        copied={copied}
        onRetry={onRetry}
        onRetract={onRetract}
        nodes={nodes}
        streaming={message.streaming}
        renderContent={renderNode}
        renderToolCall={renderToolCall}
        ask={ask}
      />
    </TermPlanContext.Provider>
    </ContentActionsContext.Provider>
  );
}

/** Copy text to the clipboard, tolerating a denied permission or a missing API. */
function copyMarkdown(markdown: string, onDone: () => void): Promise<void> {
  if (!navigator.clipboard) return Promise.resolve();
  return navigator.clipboard
    .writeText(markdown)
    .then(onDone)
    .catch(() => {
      // Clipboard access can be denied; leave the button usable for a retry.
    });
}
