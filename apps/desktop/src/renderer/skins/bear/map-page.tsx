/**
 * 学习地图页（plan-map-1208 ④）：四层分块 + 未分层、图例、右侧结构树抽屉。
 *
 * 地图数据复用 `core/map` 的视图模型；抽屉的结构树直接用科目页的
 * `subject.outline`，不重新解析书或课程。
 */

import { useContext, useEffect, useState, type ReactElement } from "react";
import { mapStrings } from "../../core/map/strings.js";
import { useLearningMap } from "../../core/map/use-learning-map.js";
import { relatedKeys, type MapNodeView } from "../../core/map/map-view.js";
import { treeView, type TreeView } from "../../core/map/tree-view.js";
import { useSubjectOutline } from "../../core/subject/use-subject-outline.js";
import { MapRoute } from "./map-route.js";
import { ShellNavContext } from "./tiles-context.js";

function MapDrawer(props: {
  id: string;
  node: MapNodeView;
  onClose: () => void;
  onOpenSubject: (id: string) => void;
  onPick: (id: string) => void;
  relatedNodes: MapNodeView[];
}): ReactElement {
  const resource = useSubjectOutline(props.id);
  const tree = resource.state.status === "ready" && resource.state.value !== null
    ? treeView(resource.state.value)
    : null;
  return (
    <aside className="bear-map-drawer" aria-label={props.node.name}>
      <button type="button" className="bear-map-x bear-btn bear-btn-icon" aria-label={mapStrings.close} onClick={props.onClose}>
        ✕
      </button>
      <h3>{props.node.name}</h3>
      <p className="bear-sp-sub">{props.node.line}</p>
      {tree === null ? (
        <p className="bear-sp-sub">
          {resource.state.status === "error" ? mapStrings.failed(resource.state.message) : mapStrings.loading}
        </p>
      ) : (
        <DrawerTree tree={tree} />
      )}
      {props.relatedNodes.length > 0 && (
        <p className="bear-map-rel">
          {mapStrings.drawerRelated}
          {props.relatedNodes.map((node) => (
            <button key={node.key} type="button" className="bear-link" onClick={() => props.onPick(node.id!)}>
              {node.name}
            </button>
          ))}
        </p>
      )}
      <button type="button" className="bear-link bear-link--md bear-map-open" onClick={() => props.onOpenSubject(props.id)}>
        {mapStrings.openSubject}
      </button>
    </aside>
  );
}

function DrawerTree({ tree }: { tree: TreeView }): ReactElement {
  return (
    <>
      <dl className="bear-map-stats">
        <div>
          <dt>{mapStrings.drawerStats.lessons}</dt>
          <dd>
            {tree.lessons.done} / {tree.lessons.total}
          </dd>
        </div>
        <div>
          <dt>{mapStrings.drawerStats.concepts}</dt>
          <dd>{tree.concepts}</dd>
        </div>
      </dl>
      {tree.books.length === 0 ? (
        <p className="bear-sp-sub">{mapStrings.noTree}</p>
      ) : (
        tree.books.map((book) => (
          <section key={book.title} className="bear-map-book">
            <h4>{book.title}</h4>
            <ul>
              {book.chapters.map((ch) => (
                <li key={ch.label} data-mark={ch.mark}>
                  <span className="bear-map-mark" aria-hidden="true" />
                  <span>
                    {ch.label} {ch.title}
                  </span>
                  <small>{ch.side}</small>
                  {ch.sections.length > 0 && (
                    <ul>
                      {ch.sections.map((sec) => (
                        <li key={sec.label} data-mark={sec.mark}>
                          <span className="bear-map-mark" aria-hidden="true" />
                          {sec.label} {sec.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
            {book.more !== null && <p className="bear-sp-sub">{book.more}</p>}
          </section>
        ))
      )}
    </>
  );
}

export function MapPage({ onOpenSubject }: { onOpenSubject: (id: string) => void }): ReactElement {
  const resource = useLearningMap();
  const nav = useContext(ShellNavContext);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"subjects" | "route">("subjects");

  useEffect(() => {
    if (selected === null) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  if (resource.state.status === "loading") {
    return <p className="bear-page-loading">{mapStrings.loading}</p>;
  }
  if (resource.state.status === "error") {
    return <p className="bear-page-loading">{mapStrings.failed(resource.state.message)}</p>;
  }

  const view = resource.state.value;
  const nodes = view.lanes.flatMap((lane) => lane.nodes);
  const selectedNode = selected === null ? undefined : nodes.find((node) => node.id === selected);
  const related = relatedKeys(view, selected);
  const relatedNodes = nodes.filter((node) => node.id !== null && related.has(node.key));

  return (
    <div className="bear-sp bear-map" data-drawer={selected !== null ? "" : undefined}>
      <div className="bear-map-inner">
        <header className="bear-sp-head">
          <b>{mapStrings.title}</b>
          <span className="bear-sp-sub">{view.summary}</span>
        </header>
        <nav className="bear-tabs bear-sp-tabs" aria-label={mapStrings.title}>
          <button
            type="button"
            className={`bear-tab bear-sp-tab${tab === "subjects" ? " is-on" : ""}`}
            aria-current={tab === "subjects" ? "page" : undefined}
            onClick={() => {
              setTab("subjects");
              setSelected(null);
            }}
          >
            {mapStrings.tabSubjects}
          </button>
          <button
            type="button"
            className={`bear-tab bear-sp-tab${tab === "route" ? " is-on" : ""}`}
            aria-current={tab === "route" ? "page" : undefined}
            onClick={() => {
              setTab("route");
              setSelected(null);
            }}
          >
            {mapStrings.tabRoute}
          </button>
        </nav>
        {tab === "route" ? (
          <MapRoute onAskControl={nav?.askControl ?? null} />
        ) : (
          <>
            <ul className="bear-map-legend">
              <li>
                <i data-state="now" />
                {mapStrings.legendNow}
              </li>
              <li>
                <i data-state="aux" />
                {mapStrings.legendAux}
              </li>
              <li>
                <i data-state="done" />
                {mapStrings.legendDone}
              </li>
              <li>
                <i data-state="todo" />
                {mapStrings.legendTodo}
              </li>
              <li>
                <i data-state="off" />
                {mapStrings.legendOff}
              </li>
            </ul>
            {view.now.length > 0 && (
              <section className="bear-map-now" aria-label={mapStrings.nowTitle}>
                {view.now.map((node) => (
                  <button
                    key={node.key}
                    type="button"
                    className="bear-map-nowcard"
                    data-state={node.state}
                    disabled={!node.clickable}
                    title={node.clickable ? undefined : mapStrings.noPage}
                    onClick={() => node.id !== null && setSelected(node.id === selected ? null : node.id)}
                  >
                    <b>{node.name}</b>
                    <span>{node.line}</span>
                    {node.progress !== null && (
                      <i className="bear-map-bar">
                        <i style={{ width: `${Math.round(node.progress * 100)}%` }} />
                      </i>
                    )}
                  </button>
                ))}
              </section>
            )}
            <div className="bear-map-lanes">
              {view.lanes.map((lane) => (
                <section key={lane.name} className="bear-map-lane bear-card bear-card--sm bear-card--fill" aria-label={lane.name}>
                  <h3>
                    {lane.name} · {lane.count}
                  </h3>
                  <div className="bear-map-list">
                    {lane.nodes.map((node) => (
                      <button
                        key={node.key}
                        type="button"
                        className={`bear-chip bear-map-chip${node.id !== null && node.id === selected ? " is-on" : ""}`}
                        data-state={node.state}
                        data-selected={node.id !== null && node.id === selected ? "" : undefined}
                        data-related={related.has(node.key) ? "" : undefined}
                        disabled={!node.clickable}
                        title={node.clickable ? undefined : mapStrings.noPage}
                        onClick={() => node.id !== null && setSelected(node.id === selected ? null : node.id)}
                      >
                        <i className="bear-map-dot" aria-hidden="true" />
                        <span>{node.name}</span>
                        <em>{node.tag}</em>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
      {selected !== null && selectedNode !== undefined && (
        <MapDrawer
          id={selected}
          node={selectedNode}
          onClose={() => setSelected(null)}
          onOpenSubject={onOpenSubject}
          onPick={setSelected}
          relatedNodes={relatedNodes}
        />
      )}
    </div>
  );
}
