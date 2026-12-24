import type { JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { FindItem } from "@shared/canvas-find.js";
import { cleanMaterialTitle, type MaterialSource } from "@shared/material.js";
import {
  beginFindAdd,
  failFindAdd,
  finishFindAdd,
  type FindAddState,
  type FindEntryState,
} from "../../core/canvas/find-store.js";
import { findStrings } from "../../core/canvas/find-strings.js";
import { findAddedNodeId, findMetaParts, findSourceKey } from "../../core/canvas/find-view.js";
import type { MaterialPlaceOutcome } from "./canvas-material-add.js";

function sourceOf(item: FindItem): MaterialSource | null {
  if (item.url !== undefined && item.url !== "") {
    const title = cleanMaterialTitle(item.title);
    return title === "" ? { url: item.url } : { url: item.url, title };
  }
  if (item.file !== undefined && item.file !== "") return { file: item.file };
  return null;
}

export function FindItemRow({
  entry,
  item,
  docNodes,
  onGoToNode,
  onPlaceItem,
  onConnectFlow,
}: {
  entry: FindEntryState;
  item: FindItem;
  docNodes: readonly CanvasDocNode[];
  onGoToNode: (nodeId: string) => void;
  onPlaceItem: (
    entryKey: string,
    source: MaterialSource,
    title: string,
  ) => Promise<MaterialPlaceOutcome>;
  onConnectFlow: (sourceId: string | null, targetId: string) => void;
}): JSX.Element {
  const addKey = findSourceKey(item);
  const addState: FindAddState | undefined = entry.addStates[addKey];
  const addedNodeId = findAddedNodeId(docNodes, item, entry.addStates);
  const startAdd = (): void => {
    const source = sourceOf(item);
    if (source === null) return;
    const replaceAdded = addState?.status === "added";
    if (!beginFindAdd(entry.key, addKey, replaceAdded)) return;
    void onPlaceItem(entry.key, source, item.title).then((result) => {
      if (result.ok) {
        finishFindAdd(entry.key, addKey, result.nodeId);
        onConnectFlow(entry.nodeId, result.nodeId);
        return;
      }
      failFindAdd(entry.key, addKey, result.error);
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
  if (addedNodeId !== null) {
    action = (
      <div className="bear-find-item-act">
        <span className="bear-find-added">{findStrings.added}</span>
        <button type="button" className="bear-link" onClick={() => onGoToNode(addedNodeId)}>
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
    const label = item.kind === "book" ? findStrings.lookIntro : findStrings.openLook;
    action = (
      <div className="bear-find-item-act">
        <a className="bear-btn bear-btn-secondary" href={item.url} target="_blank" rel="noreferrer">
          {label}
        </a>
      </div>
    );
  }
  return (
    <div className="bear-find-item" data-find-item={item.id}>
      <div className="bear-find-item-main">
        {title}
        <small className="bear-find-item-meta">
          {findMetaParts(item).map((part, index) => (
            <span key={`${index}:${part}`} className="bear-find-meta-part">
              {index === 0 ? part : `${findStrings.metaJoin}${part}`}
            </span>
          ))}
        </small>
        {item.why !== "" && <p className="bear-find-item-why">{item.why}</p>}
        {addedNodeId === null && addState?.status === "failed" && (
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
