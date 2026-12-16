/**
 * The 总控 session's study data for today (`sessions.studied`), loaded only
 * while the 总控 session is open and shaped two ways by `studiedEntries`:
 *
 * - `spans`: today's raw spans. The 周核实 rows read them (a course whose only
 *   marker today is `verify` is 进行中), so they load even when the 「今天学过」
 *   row is switched off.
 * - `entries`: the 「今天学过」 row itself, empty when the setting is off.
 *
 * Both are derived hints, so a failure is silent: the hooks return empty data
 * and the skin simply draws nothing — never a notice.
 */

import type { CycleDay, StudiedSpan } from "@shared/data-protocol.js";
import * as client from "../client.js";
import { studiedEntries, type StudiedEntry } from "./studied.js";
import { useBoardResource, type LoadResult } from "./use-resource.js";

const NEVER = new Promise<LoadResult<StudiedSpan[]>>(() => {});

/** A stable empty list: a fresh `[]` each render would recompute downstream memos. */
const NO_SPANS: StudiedSpan[] = [];

/** Today's spans; [] when disabled or on an error, null while loading. */
function useStudiedSpans(enabled: boolean, today: string): StudiedSpan[] | null {
  const resource = useBoardResource(
    () => (enabled ? client.data({ kind: "sessions.studied", date: today }) : NEVER),
    [enabled, today],
  );
  if (!enabled) return [];
  if (resource.state.status === "error") return [];
  if (resource.state.status !== "ready") return null;
  return resource.state.value;
}

export interface ControlStudied {
  /** Today's spans, [] while loading — the 周核实 rows' 进行中 reads these. */
  spans: StudiedSpan[];
  /** The 「今天学过」 row's entries, [] when the setting is off. */
  entries: StudiedEntry[];
}

/** The 总控's studied data: one load, two views (spans for the card, entries for the row). */
export function useControlStudied(
  enabled: boolean,
  show: boolean,
  today: string,
  day: CycleDay | null,
): ControlStudied {
  const spans = useStudiedSpans(enabled, today) ?? NO_SPANS;
  return { spans, entries: show ? studiedEntries(spans, day) : [] };
}
