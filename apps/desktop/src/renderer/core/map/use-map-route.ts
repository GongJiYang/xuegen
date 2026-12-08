/**
 * 学习地图「路线」页签数据：按今天取 `map.route`，切成路线视图。
 *
 * 写法照 `use-learning-map.ts`。
 */

import * as client from "../client.js";
import { useBoardResource, type BoardResource } from "../board/use-resource.js";
import { todayKey } from "../today.js";
import { routeView, type RouteView } from "./route-view.js";

export type MapRouteResource = BoardResource<RouteView>;

export function useMapRoute(): MapRouteResource {
  return useBoardResource<RouteView>(
    () =>
      client
        .data({ kind: "map.route", today: todayKey() })
        .then((result) => (result.ok ? { ok: true, data: routeView(result.data) } : result)),
    [],
  );
}
