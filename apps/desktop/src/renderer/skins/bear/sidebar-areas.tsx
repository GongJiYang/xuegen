import { useMemo, useRef, useState, type ReactElement, type RefObject } from "react";
import type { CanvasType } from "@shared/canvas-types.js";
import {
  groupSidebar,
  type SidebarLayout,
  type SidebarLayoutOp,
} from "@shared/sidebar-layout.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import type { Folder } from "../../core/nav/folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import { LOOSE_AREA_ID, type ClosedAreasApi } from "../../core/nav/sidebar-closed.js";
import { navStrings } from "../../core/nav/strings.js";
import { SidebarAreaEditHead, SidebarAreaHead } from "./sidebar-area-head.js";
import { SidebarAreaMenu } from "./sidebar-area-menu.js";
import { SidebarNewMenu } from "./sidebar-new-menu.js";
import { SidebarListRow, type EntryActions } from "./sidebar-list-row.js";
import { SidebarSubjectInput } from "./sidebar-subject-input.js";
import { areaOfKey } from "./sidebar-areas-dnd.js";
import { useMinuteNow } from "./use-minute-now.js";
import { useSidebarAreaDrag } from "./use-sidebar-area-drag.js";
import { useSidebarAreaKeys } from "./use-sidebar-area-keys.js";

export interface SidebarAreasProps {
  entries: readonly SidebarEntry[];
  folders: readonly Folder[];
  layout: SidebarLayout | null;
  selectedKey: string | null;
  actions: EntryActions;
  closed: ClosedAreasApi;
  scrollRef: RefObject<HTMLDivElement | null>;
  perform(ops: SidebarLayoutOp[], notice?: string): void;
  createSubject: CreateSubjectApi;
  creating: { areaId: string | null } | null;
  onDoneCreating(): void;
  onPlaceSubject(id: string, areaId: string | null): void;
  creatingArea: boolean;
  onCancelNewArea(): void;
  onCommitNewArea(name: string): void;
  onStartBook(areaId: string | null): void;
  onCreateCanvasIn(type: CanvasType, areaId: string | null): void;
}

function newAreaId(existing: readonly string[]): string {
  const base = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID().slice(0, 8)
    : `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  let id = `area-${base}`;
  for (let index = 2; existing.includes(id); index += 1) id = `area-${base}-${index}`;
  return id;
}

function NewAreaRow({ onCancel, onCommit }: { onCancel(): void; onCommit(name: string): void }): ReactElement {
  const [draft, setDraft] = useState("");
  return (
    <div className="bear-side-area is-new">
      <SidebarAreaEditHead
        icon
        value={draft}
        onChange={setDraft}
        onCommit={() => {
          const name = draft.trim();
          if (name === "") onCancel();
          else onCommit(name);
        }}
        onCancel={onCancel}
      />
    </div>
  );
}

export { newAreaId };

export function SidebarAreas(props: SidebarAreasProps): ReactElement {
  const { entries, folders, layout, selectedKey, actions, closed, scrollRef, perform } = props;
  const now = useMinuteNow();
  const folderByKey = useMemo(() => new Map(folders.map((folder) => [folder.key, folder])), [folders]);
  const grouped = useMemo(() => groupSidebar(entries, layout), [entries, layout]);
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [renamingAreaId, setRenamingAreaId] = useState<string | null>(null);
  const [areaDraft, setAreaDraft] = useState("");
  const [openMenu, setOpenMenu] = useState<{ id: string; kind: "more" | "add" } | null>(null);
  const doneRef = useRef(false);
  const startRenameEntry = (entry: SidebarEntry): void => {
    doneRef.current = false;
    setDraft(entry.name);
    setRenamingKey(entry.key);
  };
  const commitRename = (entry: SidebarEntry): void => {
    if (doneRef.current) return;
    doneRef.current = true;
    setRenamingKey(null);
    if (entry.canvasId !== null) actions.onRename(entry.canvasId, draft.trim());
  };
  const cancelRename = (): void => {
    doneRef.current = true;
    setRenamingKey(null);
  };
  const startRenameArea = (id: string): void => {
    const area = layout?.areas.find((item) => item.id === id);
    if (area === undefined) return;
    setAreaDraft(area.name);
    setRenamingAreaId(id);
  };
  const commitAreaRename = (id: string): void => {
    const name = areaDraft.trim();
    setRenamingAreaId(null);
    if (name !== "") perform([{ op: "renameArea", id, name }]);
  };
  const drag = useSidebarAreaDrag({ layout, scrollRef, perform });
  const keys = useSidebarAreaKeys({ layout, entries, closed, perform, startRenameEntry, startRenameArea });
  const renderRow = (entry: SidebarEntry, pinned: boolean, areaLabel?: string): ReactElement => (
    <SidebarListRow
      key={entry.key}
      entry={entry}
      folder={folderByKey.get(entry.key)}
      selected={selectedKey === entry.key}
      now={now}
      renaming={renamingKey === entry.key}
      draft={draft}
      onDraftChange={setDraft}
      onCommitRename={() => commitRename(entry)}
      onCancelRename={cancelRename}
      onStartRename={() => startRenameEntry(entry)}
      actions={actions}
      {...(areaLabel === undefined ? {} : { areaLabel })}
      pinned={pinned}
      areaId={areaOfKey(layout, entry.key)}
      areas={layout?.areas ?? []}
      drag={{
        onDragStart: (event) => drag.rowDragStart(event, entry, pinned),
        onDragOver: (event) => drag.rowDragOver(event, entry, pinned),
        onDrop: (event) => drag.rowDrop(event, entry, pinned),
        onDragEnd: drag.dragEnd,
        mark: drag.rowDropMark(entry.key),
      }}
      onKeyDown={(event) => keys.rowKeyDown(event, entry, pinned)}
    />
  );
  const addMenuFor = (areaId: string | null): ReactElement => {
    const id = areaId ?? LOOSE_AREA_ID;
    return (
      <SidebarNewMenu
        triggerLabel={navStrings.createHere}
        triggerClassName="bear-side-area-action bear-side-area-add"
        onOpenChange={(open) =>
          setOpenMenu((current) => (open ? { id, kind: "add" } : current?.id === id && current.kind === "add" ? null : current))
        }
        onPick={(type) => {
          if (type === "book") props.onStartBook(areaId);
          else props.onCreateCanvasIn(type, areaId);
        }}
      />
    );
  };
  const looseCollapsed = closed.isClosed(LOOSE_AREA_ID);
  const looseWaiting = grouped.loose.find((entry) => entry.waiting !== null)?.waiting ?? null;
  const areas = layout?.areas ?? [];
  const showLoose = grouped.loose.length > 0 || props.creating?.areaId === null;
  const subjectInput = (areaId: string | null): ReactElement => (
    <SidebarSubjectInput
      createSubject={props.createSubject}
      onDone={props.onDoneCreating}
      onPlaced={(id) => props.onPlaceSubject(id, areaId)}
    />
  );
  return (
    <div className="bear-side-areas" role="list" aria-label={navStrings.unclassified}>
      {grouped.pins.length > 0 && (
        <div className="bear-side-area is-pinned" data-area-id="pin">
          <SidebarAreaHead
            kind="pinned"
            label={navStrings.pinned}
            dropMark={drag.pinnedDropMark()}
            onDragOver={drag.pinnedDragOver}
            onDrop={drag.pinnedDrop}
            onDragEnd={drag.dragEnd}
          />
          <div className="bear-side-area-items is-pinned-items">
            {grouped.pins.map((pin) => renderRow(pin.entry, true, pin.areaName ?? navStrings.unclassified))}
          </div>
        </div>
      )}
      {areas.map((rawArea, index) => {
        const area = grouped.areas.find((item) => item.id === rawArea.id);
        if (area === undefined) return null;
        const collapsed = closed.isClosed(area.id);
        const selectedHere = collapsed && area.entries.some((entry) => entry.key === selectedKey);
        const waitingFile = area.entries.find((entry) => entry.waiting !== null)?.waiting ?? null;
        const editing = renamingAreaId === area.id;
        return (
          <div className="bear-side-area" key={area.id} data-area-id={area.id}>
            {editing ? (
              <SidebarAreaEditHead
                icon
                value={areaDraft}
                onChange={setAreaDraft}
                onCommit={() => commitAreaRename(area.id)}
                onCancel={() => setRenamingAreaId(null)}
              />
            ) : (
              <SidebarAreaHead
                kind="area"
                areaId={area.id}
                label={area.name}
                count={area.entries.length}
                collapsed={collapsed}
                selected={selectedHere}
                today={area.today}
                waitingFile={waitingFile}
                busy={area.busy}
                dropMark={drag.areaDropMark(area.id)}
                menuOpen={openMenu?.id === area.id}
                onToggle={() => closed.toggle(area.id)}
                onClick={() => closed.toggle(area.id)}
                onOpenWaiting={(file) => actions.onOpenWaiting(file)}
                onDragStart={(event) => drag.areaDragStart(event, area.id)}
                onDragOver={(event) => drag.areaDragOver(event, area.id)}
                onDrop={(event) => drag.areaDrop(event, area.id)}
                onDragEnd={drag.dragEnd}
                onKeyDown={(event) => keys.areaKeyDown(event, area.id)}
                menu={
                  <SidebarAreaMenu
                    area={rawArea}
                    first={index === 0}
                    last={index === areas.length - 1}
                    onOpenChange={(open) =>
                      setOpenMenu((current) =>
                        open ? { id: area.id, kind: "more" } : current?.id === area.id && current.kind === "more" ? null : current,
                      )
                    }
                    onRename={() => startRenameArea(area.id)}
                    onMoveUp={() => {
                      const previous = areas[index - 1];
                      if (previous !== undefined) perform([{ op: "moveArea", id: area.id, before: previous.id }]);
                    }}
                    onMoveDown={() => {
                      const after = areas[index + 2];
                      perform([{ op: "moveArea", id: area.id, before: after?.id ?? null }]);
                    }}
                    onDelete={() => {
                      perform(
                        [{ op: "deleteArea", id: area.id }],
                        navStrings.areaDeleted(area.name, rawArea.items.length),
                      );
                      closed.forget(area.id);
                    }}
                  />
                }
                addMenu={addMenuFor(area.id)}
              />
            )}
            {!collapsed && (
              <div className="bear-side-area-items">
                {props.creating?.areaId === area.id && subjectInput(area.id)}
                {area.entries.map((entry) => renderRow(entry, false))}
                {area.entries.length === 0 && props.creating?.areaId !== area.id && (
                  <p className="bear-side-area-empty">{navStrings.areaEmpty}</p>
                )}
              </div>
            )}
          </div>
        );
      })}
      {props.creatingArea && (
        <NewAreaRow onCancel={props.onCancelNewArea} onCommit={props.onCommitNewArea} />
      )}
      {showLoose && (
        <div className="bear-side-area is-loose" data-area-id={LOOSE_AREA_ID}>
          <SidebarAreaHead
            kind="loose"
            areaId={LOOSE_AREA_ID}
            label={navStrings.unclassified}
            count={grouped.loose.length}
            collapsed={looseCollapsed}
            selected={looseCollapsed && grouped.loose.some((entry) => entry.key === selectedKey)}
            today={grouped.loose.some((entry) => entry.today)}
            waitingFile={looseWaiting}
            busy={grouped.loose.some((entry) => entry.busy)}
            dropMark={drag.areaDropMark(LOOSE_AREA_ID)}
            onToggle={() => closed.toggle(LOOSE_AREA_ID)}
            onClick={() => closed.toggle(LOOSE_AREA_ID)}
            onOpenWaiting={(file) => actions.onOpenWaiting(file)}
            onDragOver={(event) => drag.areaDragOver(event, null)}
            onDrop={(event) => drag.areaDrop(event, null)}
            onDragEnd={drag.dragEnd}
            onKeyDown={(event) => keys.areaKeyDown(event, null)}
            menuOpen={openMenu?.id === LOOSE_AREA_ID}
            addMenu={addMenuFor(null)}
          />
          {!looseCollapsed && (
            <div className="bear-side-area-items">
              {props.creating?.areaId === null && subjectInput(null)}
              {grouped.loose.map((entry) => renderRow(entry, false))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
