import type { ReactElement, ReactNode } from "react";
import { Root as DropdownRoot, Trigger as DropdownTrigger } from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
import { Root as ContextRoot, Trigger as ContextTrigger } from "@animate-ui/react/primitives/radix-ui/context-menu";
import type { CanvasType } from "@shared/canvas-types.js";
import type { SidebarArea } from "@shared/sidebar-layout.js";
import type { FolderRow } from "../../core/nav/folders.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { strings } from "../../core/strings.js";
import { IconBook } from "./side-icons.js";
import { useSidebarMenuOpen } from "./sidebar-menu-scope.js";
import { MenuContent, MenuItem, MenuSeparator, MenuSub, MenuSubContent, MenuSubTrigger } from "./sidebar-menu-kit.js";
import type { MenuKind } from "./sidebar-menu-kit.js";

export function chatTitleOf(row: FolderRow, subjectName: string): string {
  return row.title === strings.actions.open || row.title === strings.actions.resume ? subjectName : row.title;
}

export function ChatLine({ row, subjectName }: { row: FolderRow; subjectName: string }): ReactElement {
  const title = chatTitleOf(row, subjectName);
  return (
    <>
      {row.lesson !== null ? (
        <>
          <span className="bear-side-lesson">{row.lesson}</span>
          <span className="bear-side-date">{row.date}</span>
          <span className="bear-side-topic">{row.topic}</span>
        </>
      ) : row.book ? (
        <>
          <span className="bear-side-bookicon" aria-hidden="true">
            <IconBook size={12} />
          </span>
          <span className="bear-side-date">{row.date}</span>
          <span className="bear-side-topic">{title}</span>
        </>
      ) : (
        <>
          <span className="bear-side-date">{row.date}</span>
          <span className="bear-side-topic">{title}</span>
        </>
      )}
      {row.waiting === true && (
        <span className="bear-side-ask" aria-label={askStrings.waitingDot}>
          {askStrings.waitingTag}
        </span>
      )}
      {row.busy && <span className="bear-side-pulse" aria-label={navStrings.busy} />}
    </>
  );
}

function targetType(entry: SidebarEntry): CanvasType {
  return entry.type === "book" ? "note" : "book";
}

function isSubject(entry: SidebarEntry): boolean {
  return entry.key.startsWith("subject:");
}

function isCourse(entry: SidebarEntry): boolean {
  return entry.key.startsWith("course:");
}

function PreviousChats({
  kind,
  entry,
  onOpenChat,
}: {
  kind: MenuKind;
  entry: SidebarEntry;
  onOpenChat(file: string): void;
}): ReactElement {
  return (
    <MenuSub kind={kind}>
      <MenuSubTrigger kind={kind}>{navStrings.previousChats(entry.chats.length)}</MenuSubTrigger>
      <MenuSubContent kind={kind} className="bear-menu bear-side-chat-menu">
        {entry.chats.map((chat) => (
          <MenuItem
            key={chat.file}
            kind={kind}
            className="bear-menu-item bear-side-chat-item"
            dataCurrent={chat.current}
            onSelect={() => onOpenChat(chat.file)}
          >
            <span className="bear-check" aria-hidden="true">
              {chat.current ? "✓" : ""}
            </span>
            <ChatLine row={chat} subjectName={entry.name} />
          </MenuItem>
        ))}
      </MenuSubContent>
    </MenuSub>
  );
}

function MoveToArea({
  kind,
  areas,
  areaId,
  onMoveToArea,
}: {
  kind: MenuKind;
  areas: readonly SidebarArea[];
  areaId: string | null;
  onMoveToArea(areaId: string | null): void;
}): ReactElement {
  const item = (id: string | null, name: string): ReactElement => (
    <MenuItem key={id ?? "loose"} kind={kind} onSelect={() => onMoveToArea(id)}>
      <span className="bear-check" aria-hidden="true">
        {areaId === id ? "✓" : ""}
      </span>
      <span>{name}</span>
    </MenuItem>
  );
  return (
    <MenuSub kind={kind}>
      <MenuSubTrigger kind={kind}>{navStrings.moveToArea}</MenuSubTrigger>
      <MenuSubContent kind={kind} className="bear-menu bear-side-chat-menu">
        {areas.map((area) => item(area.id, area.name))}
        {item(null, navStrings.unclassified)}
      </MenuSubContent>
    </MenuSub>
  );
}

export interface EntryMenuProps {
  entry: SidebarEntry;
  pinned: boolean;
  areaId: string | null;
  areas: readonly SidebarArea[];
  onOpenChat(file: string): void;
  onOpenSubjectPage(id: string): void;
  onRename(): void;
  onSwitchType(type: CanvasType): void;
  onTrash(): void;
  onTrashSubject?: (() => void) | undefined;
  onPin?: (() => void) | undefined;
  onUnpin?: (() => void) | undefined;
  onMoveToArea?: ((areaId: string | null) => void) | undefined;
}

function EntryMenuBody({ kind, ...props }: EntryMenuProps & { kind: MenuKind }): ReactElement {
  const {
    entry,
    pinned,
    areaId,
    areas,
    onOpenChat,
    onOpenSubjectPage,
    onRename,
    onSwitchType,
    onTrash,
    onTrashSubject,
    onPin,
    onUnpin,
    onMoveToArea,
  } = props;
  const subject = isSubject(entry);
  const course = isCourse(entry);
  const chat = entry.isChat;
  const canSwitch = entry.canvasId !== null && !entry.broken;
  const showSwitch = canSwitch && (subject || !course);
  const switchTarget = targetType(entry);
  const pinAction = pinned ? onUnpin : onPin;
  const first: ReactElement[] = [];
  if (!chat && subject && entry.subjectId !== null) {
    first.push(
      <MenuItem key="subject-page" kind={kind} onSelect={() => onOpenSubjectPage(entry.subjectId as string)}>
        {subjectStrings.materialsTop}
      </MenuItem>,
    );
  }
  if (!chat && entry.chats.length > 0) {
    first.push(<PreviousChats key="previous-chats" kind={kind} entry={entry} onOpenChat={onOpenChat} />);
  }
  const middle: ReactElement[] = [];
  if (pinAction !== undefined) {
    middle.push(
      <MenuItem key="pin" kind={kind} onSelect={pinAction}>
        {pinned ? navStrings.unpin : navStrings.pin}
      </MenuItem>,
    );
  }
  if (onMoveToArea !== undefined) {
    middle.push(<MoveToArea key="move" kind={kind} areas={areas} areaId={areaId} onMoveToArea={onMoveToArea} />);
  }
  if (!chat && !course) {
    middle.push(
      <MenuItem key="rename" kind={kind} onSelect={onRename}>
        {canvasStrings.rename}
      </MenuItem>,
    );
  }
  if (!chat && showSwitch) {
    middle.push(
      <MenuItem key="switch" kind={kind} onSelect={() => onSwitchType(switchTarget)}>
        {canvasStrings.switchType(switchTarget)}
      </MenuItem>,
    );
  }
  const last: ReactElement[] = [];
  if (!chat && !course) {
    last.push(
      <MenuItem
        key="trash"
        kind={kind}
        className="bear-menu-item bear-menu-item--danger"
        onSelect={() => {
          if (subject) onTrashSubject?.();
          else onTrash();
        }}
      >
        {canvasStrings.moveToTrash}
      </MenuItem>,
    );
  }
  const groups = [first, middle, last].filter((group) => group.length > 0);
  return (
    <>
      {groups.map((group, index) => (
        <MenuGroup key={index} index={index} kind={kind}>
          {group}
        </MenuGroup>
      ))}
    </>
  );
}

function MenuGroup({
  index,
  kind,
  children,
}: {
  index: number;
  kind: MenuKind;
  children: ReactNode;
}): ReactElement {
  return (
    <>
      {index > 0 && <MenuSeparator kind={kind} />}
      {children}
    </>
  );
}

export function SidebarListMenu({
  onOpenChange,
  ...props
}: EntryMenuProps & { onOpenChange?(open: boolean): void }): ReactElement {
  const { entry } = props;
  const displayName = entry.name === "" ? canvasStrings.untitled : entry.name;
  const menu = useSidebarMenuOpen(`entry:${entry.key}:more`);
  return (
    <DropdownRoot
      modal={false}
      open={menu.open}
      onOpenChange={(open) => {
        menu.onOpenChange(open);
        onOpenChange?.(open);
      }}
    >
      <DropdownTrigger asChild>
        <button type="button" className="bear-side-row-more" aria-label={canvasStrings.moreActions(displayName)}>
          ⋯
        </button>
      </DropdownTrigger>
      <MenuContent kind="dropdown" className="bear-menu bear-side-row-menu">
        <EntryMenuBody kind="dropdown" {...props} />
      </MenuContent>
    </DropdownRoot>
  );
}

export function SidebarRowContextMenu({
  children,
  onOpenChange,
  disabled = false,
  ...props
}: EntryMenuProps & { children: ReactNode; disabled?: boolean | undefined; onOpenChange?(open: boolean): void }): ReactElement {
  const menu = useSidebarMenuOpen(`entry:${props.entry.key}:context`);
  return (
    <ContextRoot
      modal={false}
      open={menu.open}
      onOpenChange={(open) => {
        menu.onOpenChange(open);
        onOpenChange?.(open);
      }}
    >
      <ContextTrigger asChild disabled={disabled}>{children}</ContextTrigger>
      <MenuContent kind="context" className="bear-menu bear-side-row-menu">
        <EntryMenuBody kind="context" {...props} />
      </MenuContent>
    </ContextRoot>
  );
}
