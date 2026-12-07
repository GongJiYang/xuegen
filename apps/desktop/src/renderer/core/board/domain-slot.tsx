/**
 * The concept page a citation opened in the left column (ask-1207 ②): the skin's
 * `DomainPanel` slot plus the Markdown renderer it needs for the page being read.
 *
 * It lives beside `App` because the slot components only exist once a skin has
 * resolved — the same reason `use-control-planbook` hands `App` props instead of
 * an element — and keeping it here keeps `App` inside its line budget.
 *
 * The citation click itself is `useDomain`'s (`options.citations`): the session
 * only draws this column while a page is open, so a listener living here would
 * stop working the moment the page closed.
 */

import type { ReactNode } from "react";
import { MessageRenderer } from "../chat/message-renderer.js";
import type { ChatController } from "../chat/useChat.js";
import type { useAnswerPanel } from "../exercise/use-answer-panel.js";
import type { SkinModule } from "../../skins/contract.js";
import type { DomainSession } from "./use-domain-session.js";
import type { DomainState } from "./use-domain.js";

export interface DomainSlotProps {
  skin: SkinModule;
  /** The open 问答 session's subject. */
  domainSession: DomainSession;
  domain: DomainState;
  controller: Pick<ChatController, "retry">;
  answers: ReturnType<typeof useAnswerPanel>;
}

export function DomainSlot({
  skin,
  domainSession,
  domain,
  controller,
  answers,
}: DomainSlotProps): ReactNode {
  const { DomainPanel } = skin.slots;
  const open = domainSession.current;
  if (open === null) return null;
  return (
    <DomainPanel
      title={open.title}
      domain={domain}
      renderMarkdown={(markdown) => (
        <MessageRenderer
          slots={skin.slots}
          content={skin.content}
          message={{ id: "domain-page", role: "assistant", markdown, streaming: false, toolCalls: [] }}
          thinking={false}
          onRetry={controller.retry}
          exerciseStatus={(i) => answers.statusOf("domain-page", i)}
          onExerciseOpen={(i) => answers.open("domain-page", i)}
        />
      )}
    />
  );
}
