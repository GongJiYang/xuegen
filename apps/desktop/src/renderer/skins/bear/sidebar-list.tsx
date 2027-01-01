import { useMemo, useState, type ReactElement, type RefObject } from "react";
import type { CanvasType } from "@shared/canvas-types.js";
import { moveEntryOp, areaOfKey, areaNameOf, firstOfArea } from "./sidebar-areas-dnd.js";
import { newAreaId, SidebarAreas } from "./sidebar-areas.js";
import { SidebarSuggestion } from "./sidebar-suggestion.js";
import type { SidebarLayout, SidebarLayoutOp } from "@shared/sidebar-layout.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { SidebarUndoOutcome, SidebarUpdateOutcome } from "../../core/nav/use-sidebar-layout.js";
import type { SidebarSearch as SidebarSearchState } from "../../core/nav/use-sidebar-search.js";
import type { Folder, FolderRow } from "../../core/nav/folders.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { groupSidebar } from "@shared/sidebar-layout.js";
import { useClosedAreas, LOOSE_AREA_ID } from "../../core/nav/sidebar-closed.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { strings } from "../../core/strings.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
import { FolderView } from "./sidebar-folders.js";
import { openSidebarEntry, SidebarList, type EntryOpenHandlers } from "./sidebar-search-list.js";
import { SidebarSearch } from "./sidebar-search.js";
import { SidebarNewMenu } from "./sidebar-new-menu.js";
import type { EntryActions } from "./sidebar-list-row.js";

export function SidebarPanel({
  search,
  onToggle,
  mainRef,
  more,
  filtering,
  allEntries,
  entries,
  folders,
  minorFolders,
  selectedKey,
  page,
  trashCount,
  cycle,
  createSubject,
  layout,
  subjectLayers,
  onLayoutOp,
  onToast,
  onClearToast,
  onCreateCanvas,
  onPage,
  onPickSession,
  onOpenCanvas,
  onOpenSubject,
  onOpenSubjectPage,
  onRenameCanvas,
  onTrashCanvas,
  onChangeCanvasType,
}: {
  search: SidebarSearchState;
  onToggle(): void;
  mainRef: RefObject<HTMLDivElement | null>;
  more: boolean;
  filtering: boolean;
  allEntries: readonly SidebarEntry[];
  entries: readonly { entry: SidebarEntry; chats: FolderRow[] }[];
  folders: readonly Folder[];
  minorFolders: readonly Folder[];
  selectedKey: string | null;
  page: NavPage;
  trashCount: number;
  cycle: PanelTile | undefined;
  createSubject: CreateSubjectApi;
  layout: SidebarLayout | null;
  subjectLayers: Readonly<Record<string, string>> | null | undefined;
  onLayoutOp?: ((op: SidebarLayoutOp) => Promise<SidebarUpdateOutcome>) | undefined;
  onToast?: ((message: string, undo?: () => void) => void) | undefined;
  onClearToast?: (() => void) | undefined;
  onCreateCanvas?: ((type?: CanvasType) => Promise<string | null> | void) | undefined;
  onPage(page: NavPage): void;
  onPickSession(file: string): void;
  onOpenCanvas(id: string): void;
  onOpenSubject(id: string): void;
  onOpenSubjectPage(id: string): void;
  onRenameCanvas(id: string, title: string): void;
  onTrashCanvas(id: string): void;
  onChangeCanvasType(id: string, type: CanvasType): void;
}): ReactElement {
  const closed = useClosedAreas();
  const [creating, setCreating] = useState<{ areaId: string | null } | null>(null);
  const [creatingArea, setCreatingArea] = useState(false);
  const [pendingCanvas, setPendingCanvas] = useState<{ existing: ReadonlySet<string> } | null>(null);
  const perform = (ops: SidebarLayoutOp[], notice?: string): void => {
    if (onLayoutOp === undefined || ops.length === 0) return;
    const undos: (() => Promise<SidebarUndoOutcome>)[] = [];
    const showNotice = (): void => {
      if (notice === undefined) return;
      let undone = false;
      onToast?.(notice, () => {
        if (undone) return;
        undone = true;
        void (async () => {
          for (const undo of [...undos].reverse()) {
            const result = await undo();
            if (!result.ok) {
              onToast?.(navStrings.sidebarUpdateFailed(result.error));
              undos.length = 0;
              return;
            }
          }
          onClearToast?.();
        })();
      });
    };
    const step = async (index: number): Promise<void> => {
      if (index >= ops.length) {
        showNotice();
        return;
      }
      const outcome = await onLayoutOp(ops[index] as SidebarLayoutOp);
      if (!outcome.ok) {
        onToast?.(navStrings.sidebarUpdateFailed(outcome.error));
        return;
      }
      undos.push(outcome.undo);
      await step(index + 1);
    };
    void step(0);
  };
  const placeNewItem = (key: string, areaId: string | null): void => {
    perform([{ op: "moveItem", key, area: areaId, before: firstOfArea(layout, areaId, key) }]);
  };
  const openArea = (areaId: string | null): void => closed.open(areaId ?? LOOSE_AREA_ID);
  const onCreateCanvasIn = (type: CanvasType, areaId: string | null): void => {
    openArea(areaId);
    const result = onCreateCanvas?.(type);
    if (result === undefined) return;
    setPendingCanvas({ existing: new Set(allEntries.map((entry) => entry.key)) });
    void result
      .then((id) => {
        if (id !== null) placeNewItem(`canvas:${id}`, areaId);
        setPendingCanvas(null);
      })
      .catch(() => setPendingCanvas(null));
  };
  const startBook = (areaId: string | null): void => {
    openArea(areaId);
    createSubject.clearError();
    setCreatingArea(false);
    setCreating({ areaId });
  };
  const folderByKey = new Map(folders.map((folder) => [folder.key, folder]));
  const handlers: EntryOpenHandlers = { onPage, onPickSession, onOpenCanvas, onOpenSubject };
  const actions: EntryActions = {
    onOpen: (entry) => openSidebarEntry(entry, folderByKey.get(entry.key), handlers),
    onOpenWaiting: (file) => {
      onPage("session");
      onPickSession(file);
    },
    onOpenChat: (file) => {
      onPage("session");
      onPickSession(file);
    },
    onOpenSubjectPage,
    onRename: onRenameCanvas,
    onTrash: onTrashCanvas,
    onChangeType: onChangeCanvasType,
    onPin: (entry) => perform([{ op: "pinItem", key: entry.key, before: null }], navStrings.pinnedToast),
    onUnpin: (entry) => perform([{ op: "unpinItem", key: entry.key }], navStrings.unpinnedToast),
    onMoveToArea: (entry, areaId) => {
      const current = areaOfKey(layout, entry.key);
      const base = layout ?? { version: 1 as const, pins: [], areas: [], loose: [] };
      const op = moveEntryOp(base, entry.key, areaId, null, "before");
      openArea(areaId);
      if (areaId !== current) perform([op], navStrings.movedToArea(areaNameOf(layout, areaId)));
      else perform([op]);
    },
  };
  const shownEntries = pendingCanvas === null
    ? allEntries
    : allEntries.filter((entry) => !entry.key.startsWith("canvas:") || pendingCanvas.existing.has(entry.key));
  const grouped = useMemo(() => groupSidebar(shownEntries, layout), [shownEntries, layout]);
  const areaLabelByKey = new Map<string, string>();
  for (const pin of grouped.pins) areaLabelByKey.set(pin.entry.key, pin.areaName ?? navStrings.unclassified);
  for (const area of grouped.areas) for (const entry of area.entries) areaLabelByKey.set(entry.key, area.name);
  for (const entry of grouped.loose) areaLabelByKey.set(entry.key, navStrings.unclassified);
  const renderFolder = (folder: Folder): ReactElement => (
    <FolderView key={filtering ? `${folder.key}:search` : folder.key} folder={folder} defaultOpen={filtering || folder.today !== null || folder.rows.some((row) => row.current)} onPage={onPage} onPickSession={onPickSession} />
  );
  return (
    <div className="bear-side-panel">
      <div className="bear-side-chrome">
        <button
          type="button"
          className="bear-side-toggle bear-btn bear-btn-icon"
          aria-label={navStrings.collapse}
          title="⌘B"
          onClick={onToggle}
        >
          ◧
        </button>
      </div>
      <SidebarSearch collapsed={false} search={search} />
      <div className="bear-side-main" ref={mainRef} data-more={more ? "true" : undefined}>
        <div className="bear-side-head">
          <span className="bear-side-head-title">{canvasStrings.groupTitle}</span>
          <SidebarNewMenu
            onPickArea={() => {
              setCreating(null);
              setCreatingArea(true);
            }}
            onPick={(type) => {
              if (type === "book") {
                startBook(null);
                return;
              }
              onCreateCanvasIn(type, null);
            }}
          />
        </div>
        {!filtering && !creating && !creatingArea && (
          <SidebarSuggestion
            key={`${layout?.hint ?? ""}:${layout?.areas.length ?? 0}`}
            entries={allEntries}
            layout={layout}
            layers={subjectLayers}
            onApply={(areas) => perform([{ op: "applySuggestion", areas }], navStrings.suggestDone)}
            onDismiss={() => perform([{ op: "dismissHint" }])}
          />
        )}
        {filtering ? (
          <SidebarList
            entries={entries}
            folders={folders}
            selectedKey={selectedKey}
            actions={actions}
            layout={layout}
            areaLabelOf={(entry) => areaLabelByKey.get(entry.key) ?? navStrings.unclassified}
          />
        ) : (
          <SidebarAreas
            entries={shownEntries}
            folders={folders}
            layout={layout}
            selectedKey={selectedKey}
            actions={actions}
            closed={closed}
            scrollRef={mainRef}
            perform={perform}
            createSubject={createSubject}
            creating={creating}
            onDoneCreating={() => setCreating(null)}
            onPlaceSubject={(id, areaId) => placeNewItem(`subject:${id}`, areaId)}
            creatingArea={creatingArea}
            onCancelNewArea={() => setCreatingArea(false)}
            onCommitNewArea={(name) => {
              const id = newAreaId((layout?.areas ?? []).map((area) => area.id));
              setCreatingArea(false);
              perform([{ op: "createArea", id, name }]);
            }}
            onStartBook={startBook}
            onCreateCanvasIn={onCreateCanvasIn}
          />
        )}
        {filtering && entries.length === 0 && minorFolders.length === 0 && (
          <p className="bear-side-empty">{navStrings.noMatch}</p>
        )}
        <div className="bear-side-minor">
          {minorFolders.map(renderFolder)}
          <button
            type="button"
            className={"bear-side-item bear-side-sub bear-side-trash" + (page === "trash" ? " is-on" : "")}
            title={trashStrings.title}
            onClick={() => onPage("trash")}
          >
            {trashStrings.nav(trashCount)}
          </button>
        </div>
      </div>
      {cycle !== undefined &&
        cycle.value !== "" &&
        cycle.value !== strings.panel.tileNoCycle && (
          <div className="bear-side-cycle">
            <b>{cycle.value}</b> {cycle.sub}
          </div>
        )}
    </div>
  );
}
