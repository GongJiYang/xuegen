/**
 * The 问答 session's top strip (ask-1207 ①): the scope line and, while nothing has
 * been asked yet, three 问法. Pure assembly — the skin's `AskIntro` slot draws it.
 */

import type { ReactNode } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import type { SkinModule } from "../../skins/contract.js";
import { askSuggestions, glossaryTerms, type AskIntroProps } from "../domain/ask-intro.js";
import { askStrings } from "../domain/ask-strings.js";
import type { DomainSession } from "./use-domain-session.js";
import type { DomainState } from "./use-domain.js";

export interface AskSlotProps {
  skin: SkinModule;
  domainSession: DomainSession;
  domain: DomainState;
  /** The open session's transcript; empty means nothing has been asked yet. */
  messages: readonly ChatMessage[];
}

export function AskSlot({ skin, domainSession, domain, messages }: AskSlotProps): ReactNode {
  const { AskIntro } = skin.slots;
  const open = domainSession.current;
  if (AskIntro === undefined || open === null) return null;
  const glossary = domain.glossary;
  const terms = glossary === null || glossary === "failed" ? null : glossaryTerms(glossary);
  const empty = messages.length === 0;
  const props: AskIntroProps = {
    title: open.title,
    subjectId: open.subject,
    scope: terms === null ? null : askStrings.scope(terms.length),
    suggestions: terms === null || !empty ? [] : askSuggestions(terms),
    empty,
    onAsk: domainSession.send,
  };
  return <AskIntro {...props} />;
}
