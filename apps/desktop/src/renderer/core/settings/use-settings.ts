/**
 * Desktop settings, from the renderer's point of view.
 *
 * Reads and writes go through the preload client; the main process owns the file
 * (`~/.xuegen/desktop.json`) and validates it. The read is normalized here so the
 * renderer never sees a hand-edited or out-of-range value.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_DESKTOP_SETTINGS,
  normalizeDesktopSettings,
  type DesktopSettings,
} from "@shared/protocol.js";
import * as client from "../client.js";

export type SettingsPatch =
  | Partial<DesktopSettings>
  | ((current: DesktopSettings) => Partial<DesktopSettings>);

export interface SettingsController {
  settings: DesktopSettings;
  /** True until the first read resolves. */
  loading: boolean;
  update(patch: SettingsPatch): void;
  /** Replace the store with an authoritative settings object (e.g. one a data
   *  write returned), so callers that write through another channel stay in sync. */
  apply(settings: DesktopSettings): void;
}

/**
 * Load settings once on mount and expose an optimistic updater.
 *
 * The update writes to the local state immediately (so a skin switch is instant)
 * and persists in the background; the store's authoritative value replaces the
 * optimistic one when the write resolves.
 */
export function useSettings(): SettingsController {
  const [settings, setState] = useState<DesktopSettings>(DEFAULT_DESKTOP_SETTINGS);
  const [loading, setLoading] = useState(true);
  const latest = useRef(DEFAULT_DESKTOP_SETTINGS);
  const version = useRef(0);

  const commit = useCallback((next: DesktopSettings) => {
    const normalized = normalizeDesktopSettings(next);
    latest.current = normalized;
    setState(normalized);
  }, []);

  useEffect(() => {
    let cancelled = false;
    client
      .getSettings()
      .then((loaded) => {
        if (!cancelled) commit(loaded);
      })
      .catch(() => {
        // The bridge is unavailable (e.g. a test harness); keep the defaults.
        if (!cancelled) commit(DEFAULT_DESKTOP_SETTINGS);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [commit]);

  const update = useCallback((input: SettingsPatch) => {
    const current = latest.current;
    const patch = typeof input === "function" ? input(current) : input;
    const id = version.current + 1;
    version.current = id;
    commit({ ...current, ...patch });
    void client
      .setSettings(patch)
      .then((stored) => {
        if (version.current !== id) return;
        commit(stored);
      })
      .catch(() => {
        // Persisting failed; the optimistic value stays for this session.
      });
  }, [commit]);

  const apply = useCallback((next: DesktopSettings) => {
    version.current += 1;
    commit(next);
  }, [commit]);

  return { settings, loading, update, apply };
}
