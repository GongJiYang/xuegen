/**
 * 每日必做 (12-05): today's items and their ticks, loaded through the data
 * channel. `edit` writes one op and reloads on success, so the card and the
 * panel tile always read the same page.
 */

import type { RoutineOp, RoutineState } from "@shared/routine.js";
import * as client from "../client.js";
import { todayKey } from "../today.js";
import { useBoardResource } from "./use-resource.js";

export interface RoutineController {
  /** null while loading or after an error. */
  state: RoutineState | null;
  error: string | null;
  edit(op: RoutineOp, name: string, extra?: { to?: string; days?: number[]; index?: number }): void;
}

export function useRoutine(): RoutineController {
  const resource = useBoardResource(() => client.data({ kind: "routine.list", date: todayKey() }), []);
  return {
    state: resource.state.status === "ready" ? resource.state.value : null,
    error: resource.state.status === "error" ? resource.state.message : null,
    edit: (op, name, extra) => {
      void resource.mutate(() =>
        client.data({ kind: "routine.edit", op, name, date: todayKey(), ...extra }),
      );
    },
  };
}
