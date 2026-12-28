/**
 * The 总控 session: one session per study cycle, not tied to any course.
 *
 * Opening it switches to the cycle's remembered session (or a fresh one). On
 * the first `ready` of a run the app lands there on its own — without sending
 * anything; the daily brief only goes out when the learner clicks 「让总控说说」
 * (askBrief), folded as 「今日简报」 in the transcript. Whether the open session
 * *is* the 总控 session is derived from the session file, so it is never out of
 * sync with what the agent actually has open.
 */

import { useCallback, useEffect, useRef } from "react";
import type { DesktopSettings } from "@shared/protocol.js";
import { compareText } from "@shared/text-order.js";
import type { ChatController } from "../chat/useChat.js";
import { strings } from "../strings.js";
import * as client from "../client.js";
import { withActionMarker } from "../chat/action-marker.js";
import { isStaleControl } from "./control-day.js";
import type { SettingsPatch } from "../settings/use-settings.js";

export interface ControlSession {
  /** True while the open session is this cycle's 总控 session. */
  isControl: boolean;
  /** The cycle of the open 总控 session (while the cycle data loads: the one settings remember it for). */
  cycle: string | null;
  /** Open the 总控 session, or focus the composer when it is already open. Does nothing outside a cycle. */
  openControl(): void;
  /** 「让总控说说」: send the daily-brief prompt, folded as 「今日简报」. */
  askBrief(): void;
  /** Send `text` in the 总控 session, switching to it first when needed. */
  sendInControl(text: string): void;
}

/**
 * Keys under which replaced 总控 files are kept. Their value is still a 总控
 * file (the guard and session list rely on it), but the key is not a cycle.
 */
export const PAST_CONTROL_PREFIX = "past-control:";
/** How many replaced 总控 files to keep before dropping the oldest. */
export const PAST_CONTROL_KEEP = 30;

/** Whether `sessionFile` is the 总控 session of `cycleId`. */
export function isControlSession(
  settings: Pick<DesktopSettings, "controlSessions">,
  cycleId: string | null,
  sessionFile: string | null,
): boolean {
  if (cycleId === null || sessionFile === null || cycleId.startsWith(PAST_CONTROL_PREFIX)) return false;
  return settings.controlSessions[cycleId] === sessionFile;
}

/** The cycle whose remembered 总控 session `sessionFile` is, or null. */
export function controlCycleOf(
  settings: Pick<DesktopSettings, "controlSessions">,
  sessionFile: string | null,
): string | null {
  if (sessionFile === null) return null;
  return (
    Object.entries(settings.controlSessions).find(
      ([key, file]) => !key.startsWith(PAST_CONTROL_PREFIX) && file === sessionFile,
    )?.[0] ?? null
  );
}

/** Remember `opened` for the cycle, keeping the replaced file as a past 总控 row. */
function withOpenedControl(
  current: Record<string, string>,
  cycleId: string,
  replaced: string | null,
  opened: string,
): Record<string, string> {
  const next = { ...current, [cycleId]: opened };
  if (replaced !== null && replaced !== opened) next[`${PAST_CONTROL_PREFIX}${replaced}`] = replaced;
  const past = Object.keys(next).filter((key) => key.startsWith(PAST_CONTROL_PREFIX));
  if (past.length > PAST_CONTROL_KEEP) {
    // File names start with an ISO timestamp, so a string sort is chronological.
    past
      .sort((a, b) => compareText(next[a] ?? "", next[b] ?? ""))
      .slice(0, past.length - PAST_CONTROL_KEEP)
      .forEach((key) => delete next[key]);
  }
  return next;
}

async function controlFileExists(file: string): Promise<boolean> {
  try {
    const result = await client.data({ kind: "sessions.exists", file });
    return result.ok ? result.data : true;
  } catch {
    return true;
  }
}

async function rememberOpenedControl(
  update: (patch: SettingsPatch) => void,
  cycleId: string,
  remembered: string | null,
  opened: string,
): Promise<void> {
  const exists = remembered === null ? false : await controlFileExists(remembered);
  update((current) => {
    const replaced = current.controlSessions[cycleId] ?? remembered;
    const keep = replaced === null || replaced === opened ? replaced : replaced === remembered ? (exists ? replaced : null) : replaced;
    return {
      controlSessions: withOpenedControl(current.controlSessions, cycleId, keep, opened),
    };
  });
}

export function useControlSession(
  controller: ChatController,
  settings: DesktopSettings,
  update: (patch: SettingsPatch) => void,
  cycleId: string | null,
  setActiveCourse: (slug: string | null) => void,
  requestFocus: () => void,
  /** The agent can open a session (ready, not disabled). */
  ready: boolean,
  /**
   * The cycle data is still loading. A relaunch restores the last session long
   * before `cycle.mjs day` answers on a real vault; without this the 总控
   * session flashes as a plain chat transcript until `cycleId` arrives.
   */
  cycleLoading = false,
  /** The note yesterday leaves today, sent right after a stale 总控 session is replaced. */
  handoff: () => Promise<string | null> = async () => null,
): ControlSession {
  const guessed = cycleLoading ? controlCycleOf(settings, controller.sessionFile) : null;
  const isControl = isControlSession(settings, cycleId, controller.sessionFile) || guessed !== null;
  const opening = useRef(false);

  const openControl = useCallback(() => {
    if (cycleId === null) return;
    // A session from an earlier study day is not today's 总控: open a fresh one,
    // remember it, and let the script-built handoff be the first thing it reads.
    const remembered = settings.controlSessions[cycleId] ?? null;
    const stale = isStaleControl(remembered, Date.now(), new Date().getTimezoneOffset());
    const known = stale ? null : remembered;
    if (isControl && !stale) {
      requestFocus();
      return;
    }
    if (opening.current) return;
    controller.guardSwitch(() => {
      opening.current = true;
      setActiveCourse(null);
      void controller
        .openSession(known, { kind: "control" })
        .then(async (opened) => {
          opening.current = false;
          if (!opened) return;
          if (opened !== known) await rememberOpenedControl(update, cycleId, remembered, opened);
          if (stale) {
            const text = await handoff();
            if (text) controller.setPreface(withActionMarker(strings.control.handoffPrompt(text), "handoff"), opened);
          }
        })
        .catch(() => {
          opening.current = false;
        });
    });
  }, [controller, cycleId, isControl, requestFocus, setActiveCourse, settings.controlSessions, update, handoff]);

  const sendInControl = useCallback(
    (text: string) => {
      if (cycleId === null || controller.disabled) return;
      const send = (): void => controller.sendCommand(text);
      const remembered = settings.controlSessions[cycleId] ?? null;
      const stale = isStaleControl(remembered, Date.now(), new Date().getTimezoneOffset());
      const known = stale ? null : remembered;
      if (isControl && !stale) {
        send();
        return;
      }
      // Not in the 总控 session: switch over first, then send — the same
      // openSession().then(...) shape as openControl, behind the same guard.
      controller.guardSwitch(() => {
        setActiveCourse(null);
        void controller.openSession(known, { kind: "control" }).then(async (opened) => {
          if (!opened) return;
          if (opened !== known) await rememberOpenedControl(update, cycleId, remembered, opened);
          if (stale) {
            const note = await handoff();
            if (note) controller.setPreface(withActionMarker(strings.control.handoffPrompt(note), "handoff"), opened);
          }
          send();
        });
      });
    },
    [controller, cycleId, isControl, setActiveCourse, settings.controlSessions, update, handoff],
  );

  const askBrief = useCallback(() => {
    // A brief is an instruction, not a lesson: sendCommand, folded as 「今日简报」.
    sendInControl(withActionMarker(strings.control.briefPrompt, "brief"));
  }, [sendInControl]);

  // Land on this cycle's 总控 session the first time the agent is ready — once
  // per run. What is on screen at that moment never counts as a choice: startup
  // restores the most recent session file, course session or not, and the agent
  // is ready before the learner can click anything.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current || !ready || cycleId === null || controller.streaming) return;
    autoOpened.current = true;
    // A microtask so the effect itself performs no synchronous setState.
    void Promise.resolve().then(openControl);
  }, [ready, cycleId, controller.streaming, openControl]);

  return { isControl, cycle: isControl ? (cycleId ?? guessed) : null, openControl, askBrief, sendInControl };
}
