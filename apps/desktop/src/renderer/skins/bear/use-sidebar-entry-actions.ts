import { useMemo, useRef, useState } from "react";
import type { CanvasType } from "@shared/canvas-types.js";
import type { SidebarLayout, SidebarLayoutOp } from "@shared/sidebar-layout.js";
import type { Folder } from "../../core/nav/folders.js";
import { LOOSE_AREA_ID, useClosedAreas, type ClosedAreasApi } from "../../core/nav/sidebar-closed.js";
import { navStrings } from "../../core/nav/strings.js";
import type { SidebarUndoOutcome, SidebarUpdateOutcome } from "../../core/nav/use-sidebar-layout.js";
import { areaNameOf, areaOfKey, moveEntryOp } from "./sidebar-areas-dnd.js";
import type { EntryActions } from "./sidebar-list-row.js";
import { openSidebarEntry, type EntryOpenHandlers } from "./sidebar-search-list.js";

export interface SidebarEntryActionInput {
  folders: readonly Folder[];
  layout: SidebarLayout | null;
  handlers: EntryOpenHandlers;
  onOpenSubjectPage(id: string): void;
  onRenameCanvas(id: string, title: string): void;
  onTrashCanvas(id: string): void;
  onRenameSubject?: ((id: string, title: string) => Promise<unknown> | void) | undefined;
  onTrashSubject?: ((id: string, name: string) => boolean | void) | undefined;
  onChangeCanvasType(id: string, type: CanvasType): void;
  onLayoutOp?: ((op: SidebarLayoutOp) => Promise<SidebarUpdateOutcome>) | undefined;
  onToast?: ((message: string, undo?: () => void) => void) | undefined;
  onClearToast?: (() => void) | undefined;
}

export function useSidebarEntryActions(input: SidebarEntryActionInput): {
  closed: ClosedAreasApi;
  perform: (ops: SidebarLayoutOp[], notice?: string) => void;
  actions: EntryActions;
} {
  const { folders, layout, handlers } = input;
  const closed = useClosedAreas();
  const folderByKey = useMemo(() => new Map(folders.map((folder) => [folder.key, folder])), [folders]);
  const update = input.onLayoutOp;
  const perform = (ops: SidebarLayoutOp[], notice?: string): void => {
    if (update === undefined || ops.length === 0) return;
    const run = update;
    const undos: (() => Promise<SidebarUndoOutcome>)[] = [];
    const showNotice = (): void => {
      if (notice === undefined) return;
      let undone = false;
      input.onToast?.(notice, () => {
        if (undone) return;
        undone = true;
        void (async () => {
          for (const undo of [...undos].reverse()) {
            const result = await undo();
            if (!result.ok) {
              input.onToast?.(navStrings.sidebarUpdateFailed(result.error));
              undos.length = 0;
              return;
            }
          }
          input.onClearToast?.();
        })();
      });
    };
    const step = async (index: number): Promise<void> => {
      if (index >= ops.length) {
        showNotice();
        return;
      }
      const outcome = await run(ops[index] as SidebarLayoutOp);
      if (!outcome.ok) {
        input.onToast?.(navStrings.sidebarUpdateFailed(outcome.error));
        return;
      }
      undos.push(outcome.undo);
      await step(index + 1);
    };
    void step(0);
  };
  const openArea = (areaId: string | null): void => closed.open(areaId ?? LOOSE_AREA_ID);
  const pendingSubjectsRef = useRef(new Set<string>());
  const [, bumpPending] = useState(0);
  const renameSubject = (id: string, title: string): void => {
    if (pendingSubjectsRef.current.has(id)) return;
    pendingSubjectsRef.current.add(id);
    bumpPending((value) => value + 1);
    const done = (): void => {
      pendingSubjectsRef.current.delete(id);
      bumpPending((value) => value + 1);
    };
    let result: Promise<unknown> | void;
    try {
      result = input.onRenameSubject?.(id, title);
    } catch {
      done();
      return;
    }
    if (result !== undefined && typeof (result as Promise<unknown>).then === "function") {
      void Promise.resolve(result).then(done, done);
      return;
    }
    done();
  };
  const actions: EntryActions = {
    onOpen: (entry) => openSidebarEntry(entry, folderByKey.get(entry.key), handlers),
    onOpenWaiting: (file) => {
      handlers.onPage("session");
      handlers.onPickSession(file);
    },
    onOpenChat: (file) => {
      handlers.onPage("session");
      handlers.onPickSession(file);
    },
    onOpenSubjectPage: input.onOpenSubjectPage,
    onRename: input.onRenameCanvas,
    onTrash: input.onTrashCanvas,
    onRenameSubject: renameSubject,
    onTrashSubject: (entry) => {
      if (entry.subjectId === null) return;
      if (input.onTrashSubject?.(entry.subjectId, entry.name) === false) return;
      perform([{ op: "trashItem", key: entry.key }], navStrings.subjectTrashed);
    },
    canRenameSubject: (id) => !pendingSubjectsRef.current.has(id),
    onChangeType: input.onChangeCanvasType,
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
  return { closed, perform, actions };
}
