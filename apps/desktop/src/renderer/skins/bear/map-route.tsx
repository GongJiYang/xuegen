/**
 * 学习地图「路线」页签（plan-map-1208 ④ / plan-model-1206 ③）。
 *
 * 一个周期一行：编号、主项 / 辅助、按资料估出的课次条与说明、右边状态。
 * 当前周期高亮，恢复周单独一行。只读，不在这里改计划。
 */

import { useEffect, useRef, useState, type ReactElement } from "react";
import { mapStrings } from "../../core/map/strings.js";
import { useMapRoute } from "../../core/map/use-map-route.js";
import { useRouteDrafts } from "../../core/route-import/use-route-drafts.js";
import { useRouteFill } from "../../core/route-import/use-route-fill.js";
import { useRouteImport } from "../../core/route-import/use-route-import.js";
import { routeImportStrings as s } from "../../core/route-import/strings.js";
import { RouteFillDialog } from "./route-fill-dialog.js";
import { RouteImportDialog } from "./route-import-dialog.js";

export function MapRoute({ onAskControl }: { onAskControl: ((text: string) => void) | null }): ReactElement {
  const resource = useMapRoute();
  const drafts = useRouteDrafts();
  const reloadAll = () => {
    drafts.reload();
    resource.reload();
  };
  const importApi = useRouteImport(reloadAll);
  const fillApi = useRouteFill(reloadAll);
  const [importOpen, setImportOpen] = useState(false);
  const [fillCycle, setFillCycle] = useState<string | null | undefined>(undefined);

  const openFill = (cycle: string | null): void => {
    setFillCycle(cycle);
    fillApi.open(cycle);
  };
  const openFillRef = useRef(openFill);
  useEffect(() => {
    openFillRef.current = openFill;
  });
  useEffect(() => {
    if (importApi.phase.step !== "accepted") return;
    openFillRef.current(null);
  }, [importApi.phase.step]);

  const acts = (
    <div className="bear-mr-acts">
      <button
        type="button"
        className="bear-btn bear-btn-secondary bear-btn--md bear-mr-act"
        onClick={() => {
          importApi.reset();
          setImportOpen(true);
        }}
      >
        {s.importButton}
      </button>
      <button type="button" className="bear-btn bear-btn-secondary bear-btn--md bear-mr-act" onClick={() => openFill(null)}>
        {s.fillButton}
      </button>
    </div>
  );

  const banner = drafts.banner;
  const bannerNode =
    banner === null ? null : (
      <>
        <div className="bear-mr-banner bear-card bear-card--sm bear-card--accent" data-kind={banner.kind}>
          <span>{banner.line}</span>
          <span className="bear-ri-grow" />
          <button
            type="button"
            className="bear-btn bear-btn--md bear-btn-secondary"
            disabled={drafts.busy}
            onClick={() => {
              if (banner.kind === "import") {
                importApi.openDraft(banner.slug);
                setImportOpen(true);
              } else {
                openFill(null);
              }
            }}
          >
            {banner.open}
          </button>
          <button
            type="button"
            className="bear-btn bear-btn--md bear-btn-ghost"
            disabled={drafts.busy}
            onClick={() => drafts.onDrop(banner.slug)}
          >
            {banner.drop}
          </button>
        </div>
        {drafts.error !== null && (
          <p className="bear-ri-error" role="status">
            {drafts.error}
          </p>
        )}
      </>
    );

  const dialog = importOpen && importApi.phase.step !== "accepted" ? (
    <RouteImportDialog
      api={importApi}
      onAskControl={onAskControl}
      onClose={() => {
        setImportOpen(false);
        importApi.keep();
      }}
    />
  ) : null;

  const fillDialog =
    fillCycle !== undefined ? (
      <RouteFillDialog
        api={fillApi}
        onAskControl={onAskControl}
        onClose={() => {
          fillApi.close();
          setFillCycle(undefined);
        }}
      />
    ) : null;

  if (resource.state.status === "loading") {
    return (
      <>
        {acts}
        {bannerNode}
        {dialog}
        {fillDialog}
        <p className="bear-page-loading">{mapStrings.loading}</p>
      </>
    );
  }
  if (resource.state.status === "error") {
    return (
      <>
        {acts}
        {bannerNode}
        {dialog}
        {fillDialog}
        <p className="bear-page-loading">{mapStrings.failed(resource.state.message)}</p>
      </>
    );
  }

  const view = resource.state.value;
  if (view.empty) {
    return (
      <>
        {acts}
        {bannerNode}
        {dialog}
        {fillDialog}
        <p className="bear-sp-sub bear-mr-empty">{mapStrings.routeEmpty}</p>
      </>
    );
  }

  return (
    <>
      {acts}
      {bannerNode}
      {dialog}
      {fillDialog}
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
              {row.tone === "warn" ? (
                <button
                  type="button"
                  className="bear-mr-status bear-mr-fill"
                  data-tone="warn"
                  onClick={() => openFill(row.label)}
                >
                  {row.status}
                </button>
              ) : (
                <span className="bear-mr-status" data-tone={row.tone}>
                  {row.status}
                </span>
              )}
            </li>
          ),
        )}
      </ol>
      <p className="bear-mr-legend">{mapStrings.routeLegend}</p>
    </>
  );
}
