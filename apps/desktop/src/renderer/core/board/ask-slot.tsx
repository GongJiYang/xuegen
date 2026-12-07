/**
 * The 问答 session's top strip (ask-1207 ①): the scope line and, while nothing has
 * been asked yet, three 问法. Pure assembly — the skin's `AskIntro` slot draws it.
 */

import type { ReactNode } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import type { DomainGlossary } from "@shared/data-protocol.js";
import type { SkinModule } from "../../skins/contract.js";
import { askSuggestions, type AskIntroProps } from "../domain/ask-intro.js";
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

/** The subject's concept pages, newest group first, then the ungrouped tail. */
function pagesOf(glossary: DomainGlossary): string[] {
  const entries = [...glossary.groups.flatMap((group) => group.terms), ...glossary.other];
  const paths = new Set<string>();
  const names: string[] = [];
  for (const entry of entries) {
    if (entry.kind !== "page" || paths.has(entry.path)) continue;
    paths.add(entry.path);
    names.push(entry.term);
  }
  return names;
}

export function AskSlot({ skin, domainSession, domain, messages }: AskSlotProps): ReactNode {
  const { AskIntro } = skin.slots;
  const open = domainSession.current;
  if (AskIntro === undefined || open === null) return null;
  const glossary = domain.glossary;
  const terms = glossary === null || glossary === "failed" ? null : pagesOf(glossary);
  const empty = messages.length === 0;
  const props: AskIntroProps = {
    title: open.title,
    scope: terms === null ? null : askStrings.scope(terms.length),
    suggestions: terms === null || !empty ? [] : askSuggestions(terms),
    empty,
    onAsk: domainSession.send,
    // 2/2 接科目页「知识点」页签
    onOpenConcepts: () => {},
  };
  return <AskIntro {...props} />;
}
