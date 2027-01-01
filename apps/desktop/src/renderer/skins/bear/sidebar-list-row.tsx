import { useState, type DragEvent, type KeyboardEventHandler, type ReactElement } from "react";
import type { CanvasType } from "@shared/canvas-types.js";
import type { SidebarArea } from "@shared/sidebar-layout.js";
import type { Folder } from "../../core/nav/folders.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import { agoLabel } from "../../core/nav/canvas-list.js";
import { entryDisplayName, entryTitle } from "../../core/nav/entry-title.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { IconBookOpen, IconCanvas, IconChat } from "./side-icons.js";
import { SidebarListMenu, SidebarRowContextMenu } from "./sidebar-list-menu.js";
import { openContextMenuOnKey } from "./sidebar-context-key.js";
import { SidebarNameInput } from "./sidebar-name-input.js";

export interface EntryActions {
  onOpen(entry: SidebarEntry): void;
  onOpenWaiting(file: string): void;
  onOpenChat(file: string): void;
  onOpenSubjectPage(id: string): void;
  onRename(id: string, title: string): void;
  onRenameSubject?(id: string, title: string): Promise<unknown> | void;
  canRenameSubject?(id: string): boolean;
  onTrash(id: string): void;
  onTrashSubject?(entry: SidebarEntry): void;
  onChangeType(id: string, type: CanvasType): void;
  onPin?(entry: SidebarEntry): void;
  onUnpin?(entry: SidebarEntry): void;
  onMoveToArea?(entry: SidebarEntry, areaId: string | null): void;
}

export interface SidebarRowDrag {
  onDragStart(event: DragEvent<HTMLDivElement>): void;
  onDragOver?(event: DragEvent<HTMLDivElement>): void;
  onDrop?(event: DragEvent<HTMLDivElement>): void;
  onDragEnd?(event: DragEvent<HTMLDivElement>): void;
  mark?: "before" | "after" | "into" | null;
}

export function SidebarListRow({
  entry,
  folder,
  selected,
  now,
  renaming,
  draft,
  onDraftChange,
  onCommitRename,
  onCancelRename,
  onStartRename,
  actions,
  areaLabel,
  pinned = false,
  areaId = null,
  areas = [],
  drag,
  onKeyDown,
}: {
  entry: SidebarEntry;
  folder: Folder | undefined;
  selected: boolean;
  now: number;
  renaming: boolean;
  draft: string;
  onDraftChange(value: string): void;
  onCommitRename(): void;
  onCancelRename(): void;
  onStartRename(): void;
  actions: EntryActions;
  areaLabel?: string | null;
  pinned?: boolean;
  areaId?: string | null;
  areas?: readonly SidebarArea[];
  drag?: SidebarRowDrag;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
}): ReactElement {
  const [menuOpen, setMenuOpen] = useState(false);
  const displayName = entryDisplayName(entry);
  const icon = (
    <span className="bear-side-row-icon" aria-hidden="true">
      {entry.isChat ? <IconChat size={16} /> : entry.type === "book" ? <IconBookOpen size={16} /> : <IconCanvas size={16} />}
    </span>
  );
  const name = renaming ? (
    <SidebarNameInput
      value={draft}
      label={navStrings.nameLabel}
      placeholder={canvasStrings.titlePlaceholder}
      onChange={onDraftChange}
      onCommit={onCommitRename}
      onCancel={onCancelRename}
    />
  ) : (
    <span className="bear-side-row-name">{displayName}</span>
  );
  const extraActions = actions.onPin === undefined && actions.onUnpin === undefined && actions.onMoveToArea === undefined ? {} : {
    onPin: () => actions.onPin?.(entry),
    onUnpin: () => actions.onUnpin?.(entry),
    onMoveToArea: (id: string | null) => actions.onMoveToArea?.(entry, id),
  };
  const menuProps = {
    entry,
    pinned,
    areaId,
    areas,
    ...extraActions,
    onOpenChat: actions.onOpenChat,
    onOpenSubjectPage: actions.onOpenSubjectPage,
    onRename: onStartRename,
    onSwitchType: (type: CanvasType) => {
      if (entry.canvasId !== null) actions.onChangeType(entry.canvasId, type);
    },
    onTrash: () => {
      if (entry.canvasId !== null) actions.onTrash(entry.canvasId);
    },
    onTrashSubject: () => actions.onTrashSubject?.(entry),
    onOpenChange: setMenuOpen,
  };
  const row = (
    <div
      className={"bear-side-row" + (selected ? " is-on" : "")}
      data-key={entry.key}
      data-type={entry.type}
      data-pinned={pinned ? "true" : undefined}
      data-drop={drag?.mark ?? undefined}
      data-menu-open={menuOpen ? "true" : undefined}
      data-renaming={renaming ? "true" : undefined}
      aria-current={renaming && selected ? "page" : undefined}
      draggable={drag !== undefined && !renaming}
      onDragStart={drag?.onDragStart}
      onDragOver={drag?.onDragOver}
      onDrop={drag?.onDrop}
      onDragEnd={drag?.onDragEnd}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.defaultPrevented || renaming) return;
        openContextMenuOnKey(event);
      }}
    >
      {renaming ? (
        <div className="bear-side-row-main">
          {icon}
          {name}
        </div>
      ) : (
        <button
          type="button"
          className="bear-side-row-main"
          data-sidebar-nav="true"
          title={entryTitle(entry, folder)}
          aria-current={selected ? "page" : undefined}
          onClick={() => actions.onOpen(entry)}
        >
          {icon}
          {name}
        </button>
      )}
      <span className="bear-side-row-tail">
        {areaLabel !== undefined && areaLabel !== null && (
          <span className="bear-side-area-chip">{areaLabel}</span>
        )}
        {entry.waiting !== null && (
          <button
            type="button"
            className="bear-side-ask"
            aria-label={askStrings.waitingDot}
            onClick={() => actions.onOpenWaiting(entry.waiting as string)}
          >
            {askStrings.waitingTag}
          </button>
        )}
        {entry.busy && <span className="bear-side-pulse" aria-label={navStrings.busy} />}
        {entry.today && <span className="bear-side-dot" aria-label="今天有课" />}
        <span className="bear-side-row-swap">
          {entry.broken ? (
            <span className="bear-side-row-broken">{canvasStrings.broken}</span>
          ) : (
            <span className="bear-side-row-ago">{agoLabel(entry.usedAt, now)}</span>
          )}
          {!renaming && <SidebarListMenu {...menuProps} />}
        </span>
      </span>
    </div>
  );
  return <SidebarRowContextMenu {...menuProps} disabled={renaming}>{row}</SidebarRowContextMenu>;
}
