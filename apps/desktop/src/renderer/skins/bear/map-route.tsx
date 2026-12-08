/**
 * 学习地图「路线」页签（plan-map-1208 ④ / plan-model-1206 ③）。
 *
 * 一个周期一行：编号、主项 / 辅助、按资料估出的课次条与说明、右边状态。
 * 当前周期高亮，恢复周单独一行。只读，不在这里改计划。
 */

import type { ReactElement } from "react";
import { mapStrings } from "../../core/map/strings.js";
import { useMapRoute } from "../../core/map/use-map-route.js";

export function MapRoute(): ReactElement {
  const resource = useMapRoute();

  if (resource.state.status === "loading") {
    return <p className="bear-page-loading">{mapStrings.loading}</p>;
  }
  if (resource.state.status === "error") {
    return <p className="bear-page-loading">{mapStrings.failed(resource.state.message)}</p>;
  }

  const view = resource.state.value;
  if (view.empty) {
    return <p className="bear-sp-sub bear-mr-empty">{mapStrings.routeEmpty}</p>;
  }

  return (
    <>
      <p className="bear-sp-sub bear-mr-summary">{view.summary}</p>
      <ol className="bear-mr">
        {view.rows.map((row) =>
          row.recovery ? (
            <li key={row.key} className="bear-mr-gap">
              {row.label}
            </li>
          ) : (
            <li
              key={row.key}
              className="bear-mr-row"
              data-when={row.when}
              aria-current={row.when === "now" ? "step" : undefined}
            >
              <b className="bear-mr-id">{row.label}</b>
              <div className="bear-mr-main">
                <span>{row.mains}</span>
                {row.aux !== "" && <small>{row.aux}</small>}
                <small className="bear-mr-dates">{row.dates}</small>
              </div>
              <i className="bear-mr-bar" data-empty={row.bar === null ? "" : undefined}>
                {row.bar !== null && <i style={{ width: `${Math.round(row.bar * 100)}%` }} />}
              </i>
              <span className="bear-mr-est">{row.est}</span>
              <span className="bear-mr-status" data-tone={row.tone}>
                {row.status}
              </span>
            </li>
          ),
        )}
      </ol>
      <p className="bear-mr-legend">{mapStrings.routeLegend}</p>
    </>
  );
}
