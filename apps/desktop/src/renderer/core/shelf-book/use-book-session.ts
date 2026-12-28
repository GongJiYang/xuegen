/**
 * The 书房's book-session wiring (shelf-1206 ②): one session per book, reused
 * forever (user 12-05), keeping the same shape as `use-domain-session.ts`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SettingsPatch } from "../settings/use-settings.js";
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
  /** Open the book's session and send `message` (already marked) once it is open. */
  openWith(slug: string, short: string, message: string): void;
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
  update(patch: SettingsPatch): void;
  setActiveCourse(slug: string | null): void;
}

export function useBookSession(input: BookSessionInput): BookSession {
  const { controller, settings, update, setActiveCourse } = input;
  // A fresh book session has no messages, so nothing marks it yet: remember which
  // book it was opened for until the first message carries the marker.
  const [pending, setPending] = useState<{ slug: string; short: string; file: string } | null>(null);
  // Every `open` bumps the count so a late `.then` from a slower click is stale.
  const opening = useRef(0);
  const deferred = useRef<{ slug: string; short: string; file: string; needsShort: boolean } | null>(null);
  // The short name of every book this run opened: a session reached through
  // `bookSessions` (陪读 / 写要点) still gets its title from here.
  const [recentShorts, setRecentShorts] = useState<Record<string, string>>({});
  const marked = useMemo(() => bookOf(controller.messages), [controller.messages]);
  const waiting = pending !== null && marked === null && controller.sessionFile === pending.file ? pending : null;
  // The open transcript is a remembered book session even when its first message
  // is 陪读 / 写要点 (no `book` marker): read its slug back from `bookSessions`.
  const mappedSlug =
    controller.sessionFile === null
      ? null
      : (Object.entries(settings.bookSessions).find(([, file]) => file === controller.sessionFile)?.[0] ?? null);
  const recentShort = mappedSlug === null ? undefined : recentShorts[mappedSlug];
  // 设置里记下的书短名（打开书的会话时写下）比本轮的内存记录更久，优先用它。
  const savedShort = mappedSlug === null ? undefined : settings.bookShorts[mappedSlug];
  const knownShort = savedShort ?? recentShort;
  const mapped = mappedSlug === null ? null : { slug: mappedSlug, short: knownShort ?? mappedSlug };
  const baseCurrent = marked ?? (waiting === null ? null : { slug: waiting.slug, short: waiting.short }) ?? mapped;
  const panel = useBookPanel(baseCurrent);
  // The outline's short name is the last fallback before the slug itself.
  const panelShort =
    mapped !== null &&
    knownShort === undefined &&
    typeof panel.view === "object" &&
    panel.view !== null
      ? panel.view.short
      : null;
  const current = baseCurrent === null ? null : panelShort === null ? baseCurrent : { ...baseCurrent, short: panelShort };

  const openBook = useCallback(
    (slug: string, short: string, after?: (file: string) => void) => {
      const role: SessionRole = { kind: "book", slug };
      const file = settings.bookSessions[slug] ?? null;
      const turn = (opening.current += 1);
      // 陪读 / 写要点 开的书的会话，标记里没有书短名：记下文件时一并记下书短名，
      // 会话列表才能给它命名（短名没变就不写）。
      const needsShort = settings.bookShorts[slug] !== short;
      // A fresh session with no messages yet: name the book until the first message marks it.
      const remember = (opened: string, persist: boolean): void => {
        setPending({ slug, short, file: opened });
        if (!persist) {
          deferred.current = { slug, short, file: opened, needsShort };
          return;
        }
        deferred.current = null;
        update((current) => ({
          bookSessions: { ...current.bookSessions, [slug]: opened },
          ...(needsShort ? { bookShorts: { ...current.bookShorts, [slug]: short } } : {}),
        }));
        after?.(opened);
      };
      // The remembered file still opens: only the short name may be new.
      const rememberShort = (): void => {
        if (needsShort) update((current) => ({ bookShorts: { ...current.bookShorts, [slug]: short } }));
      };
      const startNew = (persist: boolean): void => {
        void controller.openSession(null, role).then((opened) => {
          if (turn !== opening.current) return;
          if (opened === null) {
            setPending(null);
            return;
          }
          remember(opened, persist);
        });
      };
      deferred.current = null;
      controller.guardSwitch(() => {
        // A book session is not a course: no course page owns the left column.
        setActiveCourse(null);
        if (file === null) {
          startNew(true);
          return;
        }
        void controller.openSession(file, role).then((opened) => {
          if (turn !== opening.current) return;
          if (opened === file) {
            setPending(null);
            rememberShort();
            after?.(opened);
            return;
          }
          // Pi's `SessionManager.open` accepts a missing path, but the agent
          // refuses a file that is not an existing transcript under this home's
          // `sessions/` (`session.ts`) — it starts a fresh session instead (a
          // book session left without a question never writes its file). That
          // comes back as another file, or as null when nothing opened at all:
          // both mean the remembered file is gone, so take the 「新开」 path.
          if (opened === null) {
            startNew(false);
            return;
          }
          const persist = after !== undefined || controller.messages.length > 0 || controller.streaming;
          remember(opened, persist);
        });
      });
    },
    [controller, settings, setActiveCourse, update],
  );

  useEffect(() => {
    const waiting = deferred.current;
    if (waiting === null) return;
    if (controller.sessionFile !== waiting.file) return;
    if (controller.messages.length === 0 && !controller.streaming) return;
    deferred.current = null;
    void Promise.resolve().then(() => {
      update((current) => ({
        bookSessions: { ...current.bookSessions, [waiting.slug]: waiting.file },
        ...(waiting.needsShort ? { bookShorts: { ...current.bookShorts, [waiting.slug]: waiting.short } } : {}),
      }));
    });
  }, [controller.sessionFile, controller.messages.length, controller.streaming, update]);

  const rememberShort = useCallback((slug: string, short: string) => {
    setRecentShorts((current) => (current[slug] === short ? current : { ...current, [slug]: short }));
  }, []);

  const open = useCallback(
    (slug: string, short: string) => {
      rememberShort(slug, short);
      openBook(slug, short);
    },
    [openBook, rememberShort],
  );

  const openWith = useCallback(
    (slug: string, short: string, message: string) => {
      if (controller.disabled) return;
      rememberShort(slug, short);
      // `message` already carries its own marker (陪读 / 写要点); no `bookStrings.ask` wrapper.
      openBook(slug, short, () => controller.sendCommand(message));
    },
    [controller, openBook, rememberShort],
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
    controller.takeRetractedDraft();
  };

  return { current, open, openWith, send, panel, takeDraft };
}
