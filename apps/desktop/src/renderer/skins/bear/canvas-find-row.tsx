import type { JSX } from "react";
import type { FindItem } from "@shared/canvas-find.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { MaterialSource } from "@shared/material.js";
import {
  beginFindAdd,
  failFindAdd,
  finishFindAdd,
  type FindAddState,
  type FindEntryState,
} from "../../core/canvas/find-store.js";
import { findStrings } from "../../core/canvas/find-strings.js";
import { FIND_CARD_GAP, FIND_CARD_WIDTH, findMetaLine } from "../../core/canvas/find-view.js";
import type { MaterialPlaceOutcome } from "./canvas-material-add.js";

function sourceOf(item: FindItem): MaterialSource | null {
  if (item.url !== undefined && item.url !== "") return { url: item.url };
  if (item.file !== undefined && item.file !== "") return { file: item.file };
  return null;
}

export function FindItemRow({
  entry,
  item,
  onGoToNode,
  onPlaceItem,
  onConnectFlow,
}: {
  entry: FindEntryState;
  item: FindItem;
  onGoToNode: (nodeId: string) => void;
  onPlaceItem: (source: MaterialSource, title: string, start: CanvasPoint) => Promise<MaterialPlaceOutcome>;
  onConnectFlow: (sourceId: string | null, targetId: string) => void;
}): JSX.Element {
  const addState: FindAddState | undefined = entry.addStates[item.id];
  const startAdd = (): void => {
    const source = sourceOf(item);
    if (source === null) return;
    if (!beginFindAdd(entry.key, item.id)) return;
    const start = { x: entry.x + FIND_CARD_WIDTH + FIND_CARD_GAP, y: entry.y };
    void onPlaceItem(source, item.title, start).then((result) => {
      if (result.ok) {
        finishFindAdd(entry.key, item.id, result.nodeId);
        onConnectFlow(entry.nodeId, result.nodeId);
        return;
      }
      failFindAdd(entry.key, item.id, result.error);
    });
  };
  const title =
    item.url !== undefined && item.url !== "" ? (
      <a className="bear-find-item-title" href={item.url} target="_blank" rel="noreferrer">
        {item.title}
      </a>
    ) : (
      <span className="bear-find-item-title">{item.title}</span>
    );
  let action: JSX.Element | null = null;
  if (addState?.status === "added") {
    action = (
      <div className="bear-find-item-act">
        <span className="bear-find-added">{findStrings.added}</span>
        <button type="button" className="bear-link" onClick={() => onGoToNode(addState.nodeId)}>
          {findStrings.goSee}
        </button>
      </div>
    );
  } else if (item.kind === "own" && item.nodeId !== undefined) {
    const nodeId = item.nodeId;
    action = (
      <div className="bear-find-item-act">
        <button type="button" className="bear-btn bear-btn-secondary" onClick={() => onGoToNode(nodeId)}>
          {findStrings.goSee}
        </button>
      </div>
    );
  } else if (item.canAdd && (item.url !== undefined || item.file !== undefined)) {
    action = (
      <div className="bear-find-item-act">
        <button
          type="button"
          className="bear-btn bear-btn-secondary"
          disabled={addState?.status === "adding"}
          onClick={startAdd}
        >
          {addState?.status === "adding" ? findStrings.adding : findStrings.add}
        </button>
      </div>
    );
  } else if (!item.canAdd && item.url !== undefined) {
    action = (
      <div className="bear-find-item-act">
        <a className="bear-btn bear-btn-secondary" href={item.url} target="_blank" rel="noreferrer">
          {findStrings.lookIntro}
        </a>
      </div>
    );
  }
  return (
    <div className="bear-find-item" data-find-item={item.id}>
      <div className="bear-find-item-main">
        {title}
        <small className="bear-find-item-meta">{findMetaLine(item)}</small>
        {item.why !== "" && <p className="bear-find-item-why">{item.why}</p>}
        {addState?.status === "failed" && (
          <div className="bear-find-item-fail">
            <span role="alert">{addState.error}</span>
            {item.url !== undefined && item.url !== "" && (
              <a className="bear-link" href={item.url} target="_blank" rel="noreferrer">
                {findStrings.openInBrowser}
              </a>
            )}
          </div>
        )}
      </div>
      {action}
    </div>
  );
}
