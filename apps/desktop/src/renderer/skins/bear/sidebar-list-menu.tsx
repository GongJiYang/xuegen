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

function SwitchType({
  entry,
  onSwitchType,
}: {
  entry: SidebarEntry;
  onSwitchType(type: CanvasType): void;
}): ReactElement {
  const target = targetType(entry);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className="bear-subtrigger">{canvasStrings.switchMenu}</DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent transition={{ duration: 0 }} exitTransition={{ duration: 0 }} className="bear-menu" sideOffset={4}>
          <DropdownMenuItem onSelect={() => onSwitchType(target)}>
            {canvasStrings.switchType(target)}
          </DropdownMenuItem>
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

export function SidebarListMenu({
  entry,
  onOpenChat,
  onOpenSubjectPage,
  onRename,
  onSwitchType,
  onTrash,
  onOpenChange,
}: {
  entry: SidebarEntry;
  onOpenChat(file: string): void;
  onOpenSubjectPage(id: string): void;
  onRename(): void;
  onSwitchType(type: CanvasType): void;
  onTrash(): void;
  onOpenChange?(open: boolean): void;
}): ReactElement | null {
  if (isCourse(entry) && entry.chats.length === 0) return null;
  const displayName = entry.name === "" ? canvasStrings.untitled : entry.name;
  const subject = isSubject(entry);
  const course = isCourse(entry);
  const canSwitch = entry.canvasId !== null && !entry.broken;
  const showSwitch = canSwitch && (subject || !course);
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
              {showSwitch && <SwitchType entry={entry} onSwitchType={onSwitchType} />}
              <DropdownMenuSeparator className="bear-menu-sep" />
              <DropdownMenuItem className="bear-menu-item bear-menu-item--danger" onSelect={onTrash}>
                {canvasStrings.moveToTrash}
              </DropdownMenuItem>
            </>
          )}
          {subject && showSwitch && (
            <>
              <DropdownMenuSeparator className="bear-menu-sep" />
              <SwitchType entry={entry} onSwitchType={onSwitchType} />
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  );
}
