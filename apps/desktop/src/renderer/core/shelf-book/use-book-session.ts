/**
 * The 书房's book-session wiring (shelf-1206 ②): one session per book, reused
 * forever (user 12-05), keeping the same shape as `use-domain-session.ts`.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import type { DesktopSettings } from "@shared/protocol.js";
import type { SessionRole } from "@shared/protocol.js";
import type { ChatController } from "../chat/useChat.js";
import { withActionMarker } from "../chat/action-marker.js";
import { bookOf } from "./book.js";
import { bookStrings } from "./strings.js";
import { useBookPanel, type BookPanel } from "./use-book-panel.js";

export interface BookSession {
  /** The open book session's slug and short name, else null. */
  current: { slug: string; short: string } | null;
  /** Open the book's remembered session, or start an empty one and remember it. */
  open(slug: string, short: string): void;
  /** Send from the composer: a fresh book session's first message carries the context and marker. */
  send(text: string): void;
  /** The book's right column (分段 | 要点). */
  panel: BookPanel;
  /** The composer took the book's carried question: clear it and the controller's draft. */
  takeDraft(): void;
}

export interface BookSessionInput {
  controller: ChatController;
  settings: DesktopSettings;
  update(patch: Partial<DesktopSettings>): void;
  setActiveCourse(slug: string | null): void;
}

export function useBookSession(input: BookSessionInput): BookSession {
  const { controller, settings, update, setActiveCourse } = input;
  // A fresh book session has no messages, so nothing marks it yet: remember which
  // book it was opened for until the first message carries the marker.
  const [pending, setPending] = useState<{ slug: string; short: string; file: string } | null>(null);
  // Every `open` bumps the count so a late `.then` from a slower click is stale.
  const opening = useRef(0);
  const marked = useMemo(() => bookOf(controller.messages), [controller.messages]);
  const waiting = pending !== null && marked === null && controller.sessionFile === pending.file ? pending : null;
  const current = marked ?? (waiting === null ? null : { slug: waiting.slug, short: waiting.short });
  const panel = useBookPanel(current);

  const open = useCallback(
    (slug: string, short: string) => {
      const role: SessionRole = { kind: "book", slug };
      const file = settings.bookSessions[slug] ?? null;
      const turn = (opening.current += 1);
      // A fresh session with no messages yet: name the book until the first message marks it.
      const remember = (opened: string): void => {
        setPending({ slug, short, file: opened });
        update({ bookSessions: { ...settings.bookSessions, [slug]: opened } });
      };
      const startNew = (): void => {
        void controller.openSession(null, role).then((opened) => {
          if (turn !== opening.current) return;
          if (opened === null) {
            setPending(null);
            return;
          }
          remember(opened);
        });
      };
      controller.guardSwitch(() => {
        // A book session is not a course: no course page owns the left column.
        setActiveCourse(null);
        if (file === null) {
          startNew();
          return;
        }
        void controller.openSession(file, role).then((opened) => {
          if (turn !== opening.current) return;
          if (opened === file) {
            setPending(null);
            return;
          }
          // Pi's `SessionManager.open` accepts a missing path, but the agent
          // refuses a file that is not an existing transcript under this home's
          // `sessions/` (`session.ts`) — it starts a fresh session instead (a
          // book session left without a question never writes its file). That
          // comes back as another file, or as null when nothing opened at all:
          // both mean the remembered file is gone, so take the 「新开」 path.
          if (opened === null) {
            startNew();
            return;
          }
          remember(opened);
        });
      });
    },
    [controller, settings, setActiveCourse, update],
  );

  const send = useCallback(
    (text: string) => {
      if (waiting === null) {
        controller.send(text);
        return;
      }
      controller.send(
        withActionMarker(`${bookStrings.ask(waiting.short, waiting.slug)}${text.trim()}`, "book", {
          slug: waiting.slug,
          title: waiting.short,
        }),
      );
    },
    [controller, waiting],
  );

  const takeDraft = (): void => {
    panel.takeDraft();
    controller.takeCarriedDraft();
  };

  return { current, open, send, panel, takeDraft };
}
