/**
 * 学习地图数据：按今天的周期取 `map.subjects`，切成页面视图。
 *
 * 结构树不另写钩子：直接用 `useSubjectOutline(id, today)` + `treeView`。
 */

import * as client from "../client.js";
import { useBoardResource, type BoardResource } from "../board/use-resource.js";
import { todayKey } from "../today.js";
import { mapView, type MapView } from "./map-view.js";

export type LearningMapResource = BoardResource<MapView>;

export function useLearningMap(): LearningMapResource {
  return useBoardResource<MapView>(
    () =>
      client
        .data({ kind: "map.subjects", today: todayKey() })
        .then((result) => (result.ok ? { ok: true, data: mapView(result.data) } : result)),
    [],
  );
}
