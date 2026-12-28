/**
 * The 领域 tab's session wiring (user 11-15, `domain.html` ①): which subject the
 * open transcript belongs to, the subject list 「换科目」 offers, and opening (or
 * reopening today's) 领域 session for a subject.
 *
 * The glossary itself lives in `use-domain.ts`; this hook only knows sessions.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import type { DomainSubject } from "@shared/data-protocol.js";
import type { SessionRole } from "@shared/protocol.js";
import type { ChatController } from "../chat/useChat.js";
import * as client from "../client.js";
import { todayKey } from "../today.js";
import { domainOf, domainAskMessage } from "./domain.js";
import type { SessionGroup } from "./session-list.js";
import { useBoardResource, type LoadResult } from "./use-resource.js";

/** A subject-list request that a disabled hook never sends. */
const NEVER = new Promise<LoadResult<DomainSubject[]>>(() => {});

export interface DomainSession {
  /** The open session's subject when it is a 领域 session, else null. */
  current: { subject: string; title: string } | null;
  /** All subjects (`domain.subjects`), null while loading or when `enabled` is false; [] on error. */
  subjects: DomainSubject[] | null;
  /** Open (or reopen today's) 领域 session for a subject; `question` goes out as the first thing asked. */
  open(subject: string, title: string, question?: string): void;
  /** Send from the composer: the first question of a fresh 领域 session goes out wrapped (`domainAskMessage`), anything else as typed. */
  send(text: string): void;
}

export interface DomainSessionInput {
  /** Supplies `messages`, `guardSwitch`, `openSession`, `sendCommand`. */
  controller: ChatController;
  /** `sessionList.view.groups` — today's row is the first group when it is today. */
  sessionGroups: SessionGroup[];
  setActiveCourse(slug: string | null): void;
  /** Load `domain.subjects` only when something shows them (总控 panel or a 领域 page). */
  enabled: boolean;
}

/**
 * Today's 领域 row for `subject`, or null.
 *
 * Only the first group counts, and only when its date is today: a subject asked
 * yesterday keeps its own 领域 session in yesterday's list, and jumping back
 * into it would resume a stale conversation instead of asking again.
 */
function todayRow(groups: SessionGroup[], subject: string): string | null {
  const first = groups[0];
  if (first === undefined || first.date !== todayKey()) return null;
  const found = first.rows.find((row) => row.kind === "domain" && row.slug === subject);
  return found?.file ?? null;
}

export function useDomainSession(input: DomainSessionInput): DomainSession {
  const { controller, sessionGroups, setActiveCourse, enabled } = input;
  // A fresh 领域 session has no messages yet, so nothing marks it as one: remember
  // which subject it was opened for until the first question carries the marker.
  const [pending, setPending] = useState<{ subject: string; title: string; file: string } | null>(null);
  // Every `open` bumps the count; a late `.then` (the slower of two quick clicks)
  // then knows it is stale and must not name the session 12-01 asked for first.
  const opening = useRef(0);
  const marked = useMemo(() => domainOf(controller.messages), [controller.messages]);
  const waiting = pending !== null && marked === null && controller.sessionFile === pending.file ? pending : null;
  const current = marked ?? (waiting === null ? null : { subject: waiting.subject, title: waiting.title });
  const resource = useBoardResource(
    () => (enabled ? client.data({ kind: "domain.subjects" }) : NEVER),
    [enabled],
  );
  const subjects: DomainSubject[] | null =
    resource.state.status === "error" ? [] : resource.state.status === "ready" ? resource.state.value : null;

  const open = useCallback(
    (subject: string, title: string, question?: string) => {
      if (question !== undefined && question.trim() !== "" && controller.disabled) return;
      const role: SessionRole = { kind: "domain", subject };
      const file = todayRow(sessionGroups, subject);
      const turn = (opening.current += 1);
      controller.guardSwitch(() => {
        // A 领域 session is not a course: no course page owns the left column.
        setActiveCourse(null);
        if (file !== null) {
          setPending(null);
          // Today's session already carries its marker on the first question, so
          // anything asked here goes out as typed.
          void controller.openSession(file, role).then(() => {
            if (question !== undefined && question !== "") controller.send(question);
          });
          return;
        }
        // Nothing from today: a fresh session and no message — opening only shows the
        // glossary; the first question the user types carries the 领域 marker.
        void controller.openSession(null, role).then((opened) => {
          if (turn !== opening.current) return;
          setPending(opened === null ? null : { subject, title, file: opened });
          // A question typed on the subject page is that first question: it carries
          // the marker itself (`domainAskMessage`), not `send`'s pending wrapper.
          if (opened !== null && question !== undefined && question.trim() !== "") {
            controller.send(domainAskMessage(subject, title, question.trim()));
          }
        });
      });
    },
    [controller, sessionGroups, setActiveCourse],
  );

  const send = useCallback(
    (text: string) => {
      controller.send(waiting === null ? text : domainAskMessage(waiting.subject, waiting.title, text.trim()));
    },
    [controller, waiting],
  );

  return { current, subjects, open, send };
}

export { domainTabTitle } from "./domain.js";
