/**
 * Study-cycle view model: today's and tomorrow's place in the cycle (for 今天), the displayed month's day types and lessons (for 日历), and the route / cycle / course overview (for 总进度), loaded from `cycle.mjs` through the data channel.
 */

import type { CycleDay, CycleMonth, CycleOverview } from "@shared/data-protocol.js";
import * as client from "../client.js";
import { todayKey } from "../today.js";
import { useBoardResource, type BoardResource } from "./use-resource.js";
import { addDays } from "./planbook-range.js";

export interface CycleResource {
  today: BoardResource<CycleDay>;
  tomorrow: BoardResource<CycleDay>;
  month: BoardResource<CycleMonth>;
  overview: BoardResource<CycleOverview>;
  reload(): void;
}

export function useCycle(month: string): CycleResource {
  const todayResource = useBoardResource(() => client.data({ kind: "cycle.day", date: todayKey() }), []);
  const tomorrowResource = useBoardResource(
    () => client.data({ kind: "cycle.day", date: addDays(todayKey(), 1) }),
    [],
  );
  const monthResource = useBoardResource(() => client.data({ kind: "cycle.month", month }), [month]);
  const overviewResource = useBoardResource(
    () => client.data({ kind: "cycle.overview", date: todayKey() }),
    [],
  );
  return {
    today: todayResource,
    tomorrow: tomorrowResource,
    month: monthResource,
    overview: overviewResource,
    reload: () => {
      todayResource.reload();
      tomorrowResource.reload();
      monthResource.reload();
      overviewResource.reload();
    },
  };
}
