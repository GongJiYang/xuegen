import { useContext, type JSX } from "react";
import type { FindItem } from "@shared/canvas-find.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { MaterialSource } from "@shared/material.js";
import {
  dismissFind,
  moreFind,
  retryFind,
  stopFind,
  switchFind,
  type FindEntryState,
} from "../../core/canvas/find-store.js";
import { findStrings } from "../../core/canvas/find-strings.js";
import { FIND_ITEMS_TOTAL_MAX } from "../../core/canvas/find-view.js";
import type { MaterialPlaceOutcome } from "./canvas-material-add.js";
import { FindItemRow } from "./canvas-find-row.js";
import { ShellNavContext } from "./tiles-context.js";

function switchLabelOf(entry: FindEntryState): string {
  return entry.direction === "paper" ? findStrings.toArticle : findStrings.toPaper;
}

export function FindBody({
  entry,
  onGoToNode,
  onPlaceItem,
  onConnectFlow,
  onOpenPasteUrl,
}: {
  entry: FindEntryState;
  onGoToNode: (nodeId: string) => void;
  onPlaceItem: (source: MaterialSource, title: string, start: CanvasPoint) => Promise<MaterialPlaceOutcome>;
  onConnectFlow: (sourceId: string | null, targetId: string) => void;
  onOpenPasteUrl: () => void;
}): JSX.Element {
  const nav = useContext(ShellNavContext);
  if (entry.status === "pending") {
    return (
      <div className="bear-find-body" role="status">
        <div className="bear-find-sk-lines" aria-hidden="true">
          <span className="bear-node-sk bear-find-sk" />
          <span className="bear-node-sk bear-find-sk" />
          <span className="bear-node-sk bear-find-sk" />
        </div>
        <div className="bear-find-row">
          <span className="bear-find-msg">{findStrings.searching}</span>
          <button type="button" className="bear-link" onClick={() => stopFind(entry.key)}>
            {findStrings.stop}
          </button>
        </div>
      </div>
    );
  }
  if (entry.status === "no-key") {
    return (
      <div className="bear-find-body">
        <p className="bear-find-msg">{findStrings.noKey}</p>
        <div className="bear-find-actions">
          <button type="button" className="bear-link" onClick={() => nav?.openKeys?.()}>
            {findStrings.goKeys}
          </button>
          <button type="button" className="bear-link bear-link--soft" onClick={() => dismissFind(entry.key)}>
            {findStrings.collapse}
          </button>
        </div>
      </div>
    );
  }
  if (entry.status === "not-ready") {
    return (
      <div className="bear-find-body">
        <p className="bear-find-msg">{findStrings.notReady}</p>
        <div className="bear-find-actions">
          <button type="button" className="bear-link bear-link--soft" onClick={() => dismissFind(entry.key)}>
            {findStrings.collapse}
          </button>
        </div>
      </div>
    );
  }
  if (entry.status === "failed") {
    return (
      <div className="bear-find-body">
        <p className="bear-find-msg" role="alert">
          {entry.error ?? ""}
        </p>
        <div className="bear-find-actions">
          <button type="button" className="bear-link" onClick={() => retryFind(entry.key)}>
            {findStrings.retry}
          </button>
          <button type="button" className="bear-link bear-link--soft" onClick={() => dismissFind(entry.key)}>
            {findStrings.collapse}
          </button>
        </div>
      </div>
    );
  }
  if (entry.items.length === 0) {
    return (
      <div className="bear-find-body">
        <p className="bear-find-msg">{findStrings.empty}</p>
        <div className="bear-find-actions">
          <button type="button" className="bear-link" onClick={() => switchFind(entry.key)}>
            {switchLabelOf(entry)}
          </button>
          <button type="button" className="bear-link" onClick={onOpenPasteUrl}>
            {findStrings.pasteUrl}
          </button>
          <button type="button" className="bear-link bear-link--soft" onClick={() => dismissFind(entry.key)}>
            {findStrings.collapse}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="bear-find-body">
      {entry.note !== "" && <p className="bear-find-note">{entry.note}</p>}
      <div className="bear-find-list">
        {entry.items.map((item: FindItem) => (
          <FindItemRow
            key={item.id}
            entry={entry}
            item={item}
            onGoToNode={onGoToNode}
            onPlaceItem={onPlaceItem}
            onConnectFlow={onConnectFlow}
          />
        ))}
      </div>
      <div className="bear-find-actions">
        {entry.items.length < FIND_ITEMS_TOTAL_MAX && (
          <button type="button" className="bear-link" onClick={() => moreFind(entry.key)}>
            {findStrings.more}
          </button>
        )}
        <button type="button" className="bear-link" onClick={() => switchFind(entry.key)}>
          {switchLabelOf(entry)}
        </button>
        <button type="button" className="bear-link bear-link--soft" onClick={() => dismissFind(entry.key)}>
          {findStrings.dismissAll}
        </button>
      </div>
    </div>
  );
}
