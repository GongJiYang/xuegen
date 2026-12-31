import { useState, type DragEvent, type ReactElement } from "react";
import {
  Content as DropdownMenuContent,
  Item as DropdownMenuItem,
  Portal as DropdownMenuPortal,
  Root as DropdownMenu,
  Trigger as DropdownMenuTrigger,
} from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
import type { Folder, FolderToday } from "../../core/nav/folders.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { IconChevron } from "./side-icons.js";
import { SessionRowButton, SESSION_MIME } from "./sidebar-session-row.js";

function whenLabel(today: FolderToday): string {
  if (today.when === "today") return navStrings.todayRow;
  if (today.when === "tomorrow") return navStrings.tomorrowRow;
  if (today.when === "learning") return navStrings.learningRow;
  return (today.date ?? "").slice(5);
}

function customIdOf(folder: Folder): string | null {
  return folder.custom ? folder.key.slice("custom:".length) : null;
}

export function FolderView(props: {
  folder: Folder;
  defaultOpen: boolean;
  onPage(page: NavPage): void;
  onPickSession(file: string): void;
  customApi: CustomFoldersApi;
}): ReactElement {
  const { folder, defaultOpen, onPage, onPickSession, customApi } = props;
  const [open, setOpen] = useState(defaultOpen);
  const [showAll, setShowAll] = useState(false);
  const [drop, setDrop] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(folder.name);
  const id = customIdOf(folder);
  const rows = showAll ? folder.rows : folder.rows.slice(0, 3);

  const saveRename = (): void => {
    if (id !== null && draft.trim() !== "") customApi.rename(id, draft);
    setRenaming(false);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDrop(false);
    const file = event.dataTransfer.getData(SESSION_MIME);
    if (file !== "") customApi.move(file, id);
  };

  return (
    <div
      className="bear-side-folder"
      data-key={folder.key}
      data-drop={drop ? "true" : undefined}
      onDragEnter={(event) => {
        event.preventDefault();
        setDrop(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDrop(false);
      }}
      onDrop={onDrop}
    >
      {renaming ? (
        <input
          className="bear-input bear-input--sm bear-side-folder-input"
          value={draft}
          autoFocus
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") saveRename();
            if (event.key === "Escape") setRenaming(false);
          }}
          onBlur={() => setRenaming(false)}
        />
      ) : (
        <div className="bear-side-folder-headrow">
          <button
            type="button"
            className="bear-side-caret-btn"
            aria-label="展开 / 收起"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <span
              className="bear-side-glyph bear-side-caret"
              data-open={open ? "true" : undefined}
              aria-hidden="true"
            >
              <IconChevron size={14} />
            </span>
          </button>
          <button
            type="button"
            className="bear-side-item bear-side-folder-head"
            title={folder.name}
            onClick={() => setOpen((value) => !value)}
          >
            <span className="bear-side-text">{folder.name}</span>
            {folder.waiting ? (
              <span className="bear-side-ask" aria-label={askStrings.waitingDot}>
                {askStrings.waitingTag}
              </span>
            ) : (
              folder.dot === "today" && <span className="bear-side-dot" aria-label="今天有课" />
            )}
          </button>
          {folder.custom && id !== null && (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="bear-side-folder-more"
                  aria-label={navStrings.rename}
                >
                  ⋯
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent transition={{ duration: 0 }} exitTransition={{ duration: 0 }} className="bear-menu bear-side-row-menu" align="end" sideOffset={4}>
                  <DropdownMenuItem
                    className="bear-menu-item bear-menu-item--sm"
                    onSelect={() => {
                      setDraft(folder.name);
                      setRenaming(true);
                    }}
                  >
                    {navStrings.rename}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="bear-menu-item bear-menu-item--sm"
                    onSelect={() => {
                      if (window.confirm(navStrings.removeConfirm(folder.name))) customApi.remove(id);
                    }}
                  >
                    {navStrings.removeFolder}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenu>
          )}
        </div>
      )}
      {open && (
        <div className="bear-side-folder-kids">
          {(folder.todayRows ?? (folder.today === null ? [] : [folder.today])).map((today, index) => (
            <button
              key={`${today.full}-${today.label}-${index}`}
              type="button"
              className={"bear-side-item bear-side-sub bear-side-today" + (today.active ? " is-on" : "")}
              title={today.full}
              onClick={() => {
                if (today.when !== "learning") onPage("session");
                today.open();
              }}
            >
              {today.label !== "" && (
                <>
                  {today.when !== "none" && (
                    <span className="bear-side-when">{whenLabel(today)}</span>
                  )}
                  <span className="bear-side-topic is-today">
                    {[today.label, today.topic].filter((part) => part !== "").join(" ")}
                  </span>
                </>
              )}
              {today.busy ? (
                <span className="bear-side-busy">{navStrings.busy}</span>
              ) : (
                <span className={"bear-side-go" + (today.label === "" ? " bear-side-go-solo" : "")}>
                  {today.when === "learning" ? navStrings.continueLearning : today.started ? navStrings.continueLesson : navStrings.startLesson}
                </span>
              )}
              {today.busy && <span className="bear-side-pulse" aria-label={navStrings.busy} />}
            </button>
          ))}
          {rows.map((row) => (
            <SessionRowButton key={row.file} row={row} onPage={onPage} onPickSession={onPickSession} />
          ))}
          {folder.rows.length > 3 && (
            <button type="button" className="bear-link bear-link--soft bear-side-more" onClick={() => setShowAll((value) => !value)}>
              {showAll ? navStrings.less : navStrings.older(folder.rows.length - 3)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
