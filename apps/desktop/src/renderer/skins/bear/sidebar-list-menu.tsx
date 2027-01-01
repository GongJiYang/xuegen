import type { ReactElement } from "react";
import {
  Content as DropdownMenuContent,
  Item as DropdownMenuItem,
  Portal as DropdownMenuPortal,
  Root as DropdownMenu,
  Separator as DropdownMenuSeparator,
  Sub as DropdownMenuSub,
  SubContent as DropdownMenuSubContent,
  SubTrigger as DropdownMenuSubTrigger,
  Trigger as DropdownMenuTrigger,
} from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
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
  entry,
  onOpenChat,
}: {
  entry: SidebarEntry;
  onOpenChat(file: string): void;
}): ReactElement {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className="bear-subtrigger">
        {navStrings.previousChats(entry.chats.length)}
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent transition={{ duration: 0 }} exitTransition={{ duration: 0 }} className="bear-menu bear-side-chat-menu" sideOffset={4}>
          {entry.chats.map((chat) => (
            <DropdownMenuItem
              key={chat.file}
              className="bear-menu-item bear-side-chat-item"
              data-current={chat.current ? "true" : undefined}
              onSelect={() => onOpenChat(chat.file)}
            >
              <span className="bear-check" aria-hidden="true">
                {chat.current ? "✓" : ""}
              </span>
              <ChatLine row={chat} subjectName={entry.name} />
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

function MoveToArea({
  areas,
  areaId,
  onMoveToArea,
}: {
  areas: readonly SidebarArea[];
  areaId: string | null;
  onMoveToArea(areaId: string | null): void;
}): ReactElement {
  const item = (id: string | null, name: string, icon: string): ReactElement => (
    <DropdownMenuItem key={id ?? "loose"} onSelect={() => onMoveToArea(id)}>
      <span className="bear-check" aria-hidden="true">
        {areaId === id ? "✓" : ""}
      </span>
      <span>{icon}{name}</span>
    </DropdownMenuItem>
  );
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className="bear-subtrigger">{navStrings.moveToArea}</DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent transition={{ duration: 0 }} exitTransition={{ duration: 0 }} className="bear-menu bear-side-chat-menu" sideOffset={4}>
          {areas.map((area) => item(area.id, area.name, ""))}
          {item(null, navStrings.unclassified, "")}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

export function SidebarListMenu({
  entry,
  pinned,
  areaId,
  areas,
  onOpenChat,
  onOpenSubjectPage,
  onRename,
  onSwitchType,
  onTrash,
  onPin,
  onUnpin,
  onMoveToArea,
  onOpenChange,
}: {
  entry: SidebarEntry;
  pinned: boolean;
  areaId: string | null;
  areas: readonly SidebarArea[];
  onOpenChat(file: string): void;
  onOpenSubjectPage(id: string): void;
  onRename(): void;
  onSwitchType(type: CanvasType): void;
  onTrash(): void;
  onPin?: (() => void) | undefined;
  onUnpin?: (() => void) | undefined;
  onMoveToArea?: ((areaId: string | null) => void) | undefined;
  onOpenChange?(open: boolean): void;
}): ReactElement {
  const displayName = entry.name === "" ? canvasStrings.untitled : entry.name;
  const subject = isSubject(entry);
  const course = isCourse(entry);
  const chat = entry.isChat;
  const canSwitch = entry.canvasId !== null && !entry.broken;
  const showSwitch = canSwitch && (subject || !course);
  const switchTarget = targetType(entry);
  const pinItem = pinned ? (
    <DropdownMenuItem onSelect={onUnpin}>{navStrings.unpin}</DropdownMenuItem>
  ) : (
    <DropdownMenuItem onSelect={onPin}>{navStrings.pin}</DropdownMenuItem>
  );
  const pinAction = pinned ? onUnpin : onPin;
  const moveItem = onMoveToArea === undefined ? null : (
    <MoveToArea areas={areas} areaId={areaId} onMoveToArea={onMoveToArea} />
  );
  return (
    <DropdownMenu modal={false} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="bear-side-row-more"
          aria-label={canvasStrings.moreActions(displayName)}
        >
          ⋯
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent transition={{ duration: 0 }} exitTransition={{ duration: 0 }} className="bear-menu bear-side-row-menu" align="end" sideOffset={4}>
          {chat ? (
            <>
              {pinAction !== undefined && pinItem}
              {moveItem}
            </>
          ) : (
            <>
              {subject && entry.subjectId !== null && (
                <DropdownMenuItem onSelect={() => onOpenSubjectPage(entry.subjectId as string)}>
                  {subjectStrings.materialsTop}
                </DropdownMenuItem>
              )}
              {!course && entry.chats.length > 0 && <PreviousChats entry={entry} onOpenChat={onOpenChat} />}
              {course && entry.chats.length > 0 && <PreviousChats entry={entry} onOpenChat={onOpenChat} />}
              {!subject && !course && (
                <>
                  <DropdownMenuItem onSelect={onRename}>{canvasStrings.rename}</DropdownMenuItem>
                  {showSwitch && (
                    <DropdownMenuItem onSelect={() => onSwitchType(switchTarget)}>
                      {canvasStrings.switchType(switchTarget)}
                    </DropdownMenuItem>
                  )}
                  {pinAction !== undefined && pinItem}
                  {moveItem}
                  <DropdownMenuSeparator className="bear-menu-sep" />
                  <DropdownMenuItem className="bear-menu-item bear-menu-item--danger" onSelect={onTrash}>
                    {canvasStrings.moveToTrash}
                  </DropdownMenuItem>
                </>
              )}
              {subject && showSwitch && (
                <>
                  <DropdownMenuSeparator className="bear-menu-sep" />
                  <DropdownMenuItem onSelect={() => onSwitchType(switchTarget)}>
                    {canvasStrings.switchType(switchTarget)}
                  </DropdownMenuItem>
                </>
              )}
              {(subject || course) && pinAction !== undefined && pinItem}
              {(subject || course) && moveItem}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  );
}
