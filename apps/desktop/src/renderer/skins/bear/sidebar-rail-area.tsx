import { useEffect, useMemo, useRef, type ReactElement } from "react";
import {
  Content as PopoverContent,
  Portal as PopoverPortal,
  Root as Popover,
  Trigger as PopoverTrigger,
} from "@animate-ui/react/primitives/radix-ui/popover";
import type { SidebarGroupedArea, SidebarLayout } from "@shared/sidebar-layout.js";
import type { Folder } from "../../core/nav/folders.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import { railTileText } from "../../core/nav/rail-label.js";
import { navStrings } from "../../core/nav/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { RailTip } from "./sidebar-item.js";
import { SidebarListRow, type EntryActions } from "./sidebar-list-row.js";
import { useMinuteNow } from "./use-minute-now.js";
import { useSidebarEntryRename } from "./use-sidebar-entry-rename.js";

function focusRowInList(list: HTMLElement | null, selectedKey: string | null): void {
  if (list === null) return;
  const rows = [...list.querySelectorAll<HTMLElement>(".bear-side-row")];
  const selected = rows.find((row) => row.getAttribute("data-key") === selectedKey);
  const target = selected ?? rows[0];
  target?.querySelector<HTMLButtonElement>(".bear-side-row-main")?.focus();
}

function keepOpenInsideMenu(event: { target: EventTarget | null; preventDefault(): void }): void {
  if (event.target instanceof Element && event.target.closest(".bear-menu, [role='menu']") !== null) {
    event.preventDefault();
  }
}

export interface SidebarRailAreaProps {
  area: SidebarGroupedArea<SidebarEntry>;
  loose: boolean;
  open: boolean;
  suppressTooltip: boolean;
  onOpenChange(open: boolean): void;
  selectedKey: string | null;
  folders: readonly Folder[];
  layout: SidebarLayout | null;
  actions: EntryActions;
}

export function SidebarRailArea(props: SidebarRailAreaProps): ReactElement {
  const { area, loose, open, suppressTooltip, onOpenChange, selectedKey, folders, layout, actions } = props;
  const now = useMinuteNow();
  const rename = useSidebarEntryRename(actions.onRename);
  const listRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);
  const folderByKey = useMemo(() => new Map(folders.map((folder) => [folder.key, folder])), [folders]);
  const rowAreaId = loose ? null : area.id;
  const tileText = loose ? "…" : railTileText(area.name);
  const labelParts = [navStrings.areaRailLabel(area.name, area.entries.length)];
  if (area.today) labelParts.push("今天有课");
  if (area.waiting) labelParts.push(askStrings.waitingTag);
  const ariaLabel = labelParts.join(" · ");
  const close = (): void => onOpenChange(false);
  const rowActions: EntryActions = {
    ...actions,
    onOpen: (entry) => {
      actions.onOpen(entry);
      close();
    },
    onOpenWaiting: (file) => {
      actions.onOpenWaiting(file);
      close();
    },
    onOpenChat: (file) => {
      actions.onOpenChat(file);
      close();
    },
    onOpenSubjectPage: (id) => {
      actions.onOpenSubjectPage(id);
      close();
    },
    onMoveToArea: (entry, areaId) => {
      actions.onMoveToArea?.(entry, areaId);
      if (area.entries.length <= 1 && areaId !== rowAreaId) close();
    },
    onTrash: (id) => {
      actions.onTrash(id);
      if (area.entries.length <= 1) close();
    },
    ...(actions.onPin === undefined
      ? {}
      : {
          onPin: (entry) => {
            actions.onPin?.(entry);
            if (area.entries.length <= 1) close();
          },
        }),
  };
  useEffect(() => {
    if (open && area.entries.length === 0) onOpenChange(false);
  }, [open, area.entries.length, onOpenChange]);
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    focusRowInList(listRef.current, selectedKey);
  }, [open, selectedKey]);
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <RailTip label={area.name} suppressed={open || suppressTooltip}>
        <PopoverTrigger asChild>
          <button
            ref={triggerRef}
            type="button"
            className={"bear-side-tile bear-side-tile-area" + (area.entries.some((entry) => entry.key === selectedKey) ? " is-on" : "")}
            data-area-id={area.id}
            aria-label={ariaLabel}
          >
            {tileText}
            {area.today && <span className="bear-side-tile-dot" aria-label="今天有课" />}
            {area.waiting && <span className="bear-side-tile-ask" aria-label={askStrings.waitingDot} />}
          </button>
        </PopoverTrigger>
      </RailTip>
      <PopoverPortal>
        <PopoverContent
          className="bear-pop bear-side-rail-area"
          data-area-id={area.id}
          side="right"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          exitTransition={{ duration: 0 }}
          aria-label={area.name}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            focusRowInList(listRef.current, selectedKey);
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (document.activeElement === document.body) triggerRef.current?.focus();
          }}
          onEscapeKeyDown={(event) => {
            if (rename.renamingKey !== null) {
              event.preventDefault();
              return;
            }
            event.preventDefault();
            onOpenChange(false);
            triggerRef.current?.focus();
          }}
          onPointerDownOutside={keepOpenInsideMenu}
          onFocusOutside={keepOpenInsideMenu}
          onInteractOutside={keepOpenInsideMenu}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
            const list = listRef.current;
            if (list === null) return;
            const rows = [...list.querySelectorAll<HTMLButtonElement>(".bear-side-row-main")];
            if (rows.length === 0) return;
            const activeRow = event.target instanceof Element ? event.target.closest(".bear-side-row") : null;
            const at = activeRow === null ? -1 : rows.findIndex((main) => main.closest(".bear-side-row") === activeRow);
            const step = event.key === "ArrowDown" ? 1 : -1;
            const next = at < 0 ? (step > 0 ? 0 : rows.length - 1) : (at + step + rows.length) % rows.length;
            event.preventDefault();
            rows[next]?.focus();
          }}
        >
          <div className="bear-side-rail-area-head">{area.name}</div>
          <div className="bear-side-rail-area-list" ref={listRef}>
            {area.entries.map((entry) => (
              <SidebarListRow
                key={entry.key}
                entry={entry}
                folder={folderByKey.get(entry.key)}
                selected={selectedKey === entry.key}
                now={now}
                renaming={rename.renamingKey === entry.key}
                draft={rename.draft}
                onDraftChange={rename.setDraft}
                onCommitRename={() => rename.commitRename(entry)}
                onCancelRename={rename.cancelRename}
                onStartRename={() => rename.startRename(entry)}
                actions={rowActions}
                pinned={false}
                areaId={rowAreaId}
                areas={layout?.areas ?? []}
              />
            ))}
          </div>
        </PopoverContent>
      </PopoverPortal>
    </Popover>
  );
}
