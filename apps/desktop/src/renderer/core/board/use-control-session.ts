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
  isControl: boolean;
  openControl(): void;
  askBrief(): void;
  sendInControl(text: string): void;
}

export const CONTROL_KEY = "control";
export const PAST_CONTROL_PREFIX = "past-control:";
export const PAST_CONTROL_KEEP = 30;

const isPastControlKey = (key: string): boolean => key.startsWith(PAST_CONTROL_PREFIX);
const baseName = (file: string): string => file.slice(file.lastIndexOf("/") + 1);

export function currentControlFile(settings: Pick<DesktopSettings, "controlSessions">): string | null {
  const sessions = settings.controlSessions;
  if (sessions[CONTROL_KEY] !== undefined) return sessions[CONTROL_KEY];
  let newest: string | null = null;
  for (const [key, file] of Object.entries(sessions)) {
    if (isPastControlKey(key)) continue;
    if (newest === null || compareText(baseName(file), baseName(newest)) > 0) newest = file;
  }
  return newest;
}

export function isControlSession(
  settings: Pick<DesktopSettings, "controlSessions">,
  sessionFile: string | null,
): boolean {
  if (sessionFile === null) return false;
  return currentControlFile(settings) === sessionFile;
}

function withOpenedControl(
  current: Record<string, string>,
  opened: string,
  replaced: string | null,
  missing: string | null,
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, file] of Object.entries(current)) {
    if (isPastControlKey(key)) next[key] = file;
  }
  for (const [key, file] of Object.entries(current)) {
    if (isPastControlKey(key) || file === opened || file === missing) continue;
    next[`${PAST_CONTROL_PREFIX}${file}`] = file;
  }
  if (replaced !== null && replaced !== opened && replaced !== missing) {
    next[`${PAST_CONTROL_PREFIX}${replaced}`] = replaced;
  }
  next[CONTROL_KEY] = opened;
  const past = Object.keys(next).filter(isPastControlKey);
  if (past.length > PAST_CONTROL_KEEP) {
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
  remembered: string | null,
  opened: string,
): Promise<void> {
  const exists = remembered === null ? false : await controlFileExists(remembered);
  update((current) => {
    const replaced = currentControlFile(current) ?? remembered;
    const missing = replaced !== null && replaced === remembered && !exists ? replaced : null;
    return {
      controlSessions: withOpenedControl(current.controlSessions, opened, replaced, missing),
    };
  });
}

export function useControlSession(
  controller: ChatController,
  settings: DesktopSettings,
  update: (patch: SettingsPatch) => void,
  setActiveCourse: (slug: string | null) => void,
  requestFocus: () => void,
  ready: boolean,
  settingsLoading = false,
  handoff: () => Promise<string | null> = async () => null,
): ControlSession {
  const isControl = isControlSession(settings, controller.sessionFile);
  const opening = useRef(false);

  const openControl = useCallback(() => {
    if (settingsLoading) return;
    const remembered = currentControlFile(settings);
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
          if (opened !== known) await rememberOpenedControl(update, remembered, opened);
          if (stale) {
            const text = await handoff();
            if (text) controller.setPreface(withActionMarker(strings.control.handoffPrompt(text), "handoff"), opened);
          }
        })
        .catch(() => {
          opening.current = false;
        });
    });
  }, [controller, isControl, requestFocus, setActiveCourse, settings, settingsLoading, update, handoff]);

  const sendInControl = useCallback(
    (text: string) => {
      if (settingsLoading || controller.disabled) return;
      const send = (): void => controller.sendCommand(text);
      const remembered = currentControlFile(settings);
      const stale = isStaleControl(remembered, Date.now(), new Date().getTimezoneOffset());
      const known = stale ? null : remembered;
      if (isControl && !stale) {
        send();
        return;
      }
      controller.guardSwitch(() => {
        setActiveCourse(null);
        void controller.openSession(known, { kind: "control" }).then(async (opened) => {
          if (!opened) return;
          if (opened !== known) await rememberOpenedControl(update, remembered, opened);
          if (stale) {
            const note = await handoff();
            if (note) controller.setPreface(withActionMarker(strings.control.handoffPrompt(note), "handoff"), opened);
          }
          send();
        });
      });
    },
    [controller, isControl, setActiveCourse, settings, settingsLoading, update, handoff],
  );

  const askBrief = useCallback(() => {
    sendInControl(withActionMarker(strings.control.briefPrompt, "brief"));
  }, [sendInControl]);

  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current || !ready || settingsLoading || controller.streaming) return;
    autoOpened.current = true;
    void Promise.resolve().then(openControl);
  }, [ready, settingsLoading, controller.streaming, openControl]);

  return { isControl, openControl, askBrief, sendInControl };
}
