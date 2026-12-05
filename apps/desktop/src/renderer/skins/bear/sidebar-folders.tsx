import { useState, type DragEvent, type ReactElement } from "react";
import type { Folder } from "../../core/nav/folders.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";

const SESSION_MIME = "text/x-xuegen-session";

function customIdOf(folder: Folder): string | null {
  return folder.custom ? folder.key.slice("custom:".length) : null;
}

/** One 科目 folder: its head, today's lesson, recent sessions and 「在 X 里问」. */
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
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(folder.name);
  const id = customIdOf(folder);
  const rows = showAll ? folder.rows : folder.rows.slice(0, 5);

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
          className="bear-side-folder-input"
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
            className="bear-side-item bear-side-folder-head"
            aria-expanded={open}
            title={folder.name}
            onClick={() => setOpen((value) => !value)}
          >
            <span className="bear-side-glyph" aria-hidden="true">
              {open ? "▾" : "▸"}
            </span>
            <span className="bear-side-text">{folder.name}</span>
            {folder.dot === "today" && <span className="bear-side-dot" aria-label="今天有课" />}
          </button>
          {folder.custom && (
            <button
              type="button"
              className="bear-side-folder-more"
              aria-label={navStrings.rename}
              onClick={() => setMenu((value) => !value)}
            >
              ⋯
            </button>
          )}
        </div>
      )}
      {menu && id !== null && (
        <div className="bear-side-folder-menu">
          <button
            type="button"
            onClick={() => {
              setDraft(folder.name);
              setRenaming(true);
              setMenu(false);
            }}
          >
            {navStrings.rename}
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm(navStrings.removeConfirm(folder.name))) customApi.remove(id);
              setMenu(false);
            }}
          >
            {navStrings.removeFolder}
          </button>
        </div>
      )}
      {open && (
        <>
          {folder.today !== null && (
            <button
              type="button"
              className={"bear-side-item bear-side-sub" + (folder.today.active ? " is-on" : "")}
              title={folder.today.full}
              onClick={() => {
                onPage("session");
                folder.today?.open();
              }}
            >
              {folder.today.label === "" ? (
                folder.today.started ? navStrings.continueLesson : navStrings.startLesson
              ) : (
                <>
                  {navStrings.lessonPrefix}
                  {folder.today.label}
                </>
              )}
              {folder.today.busy && <span className="bear-side-busy">{navStrings.busy}</span>}
            </button>
          )}
          {rows.map((row) => (
            <button
              key={row.file}
              type="button"
              className={"bear-side-item bear-side-sub" + (row.current ? " is-on" : "")}
              draggable
              title={row.title}
              onDragStart={(event) => event.dataTransfer.setData(SESSION_MIME, row.file)}
              onClick={() => {
                onPage("session");
                onPickSession(row.file);
              }}
            >
              {row.title}
            </button>
          ))}
          {folder.rows.length > 5 && (
            <button type="button" className="bear-side-more" onClick={() => setShowAll((value) => !value)}>
              {showAll ? navStrings.less : navStrings.more}
            </button>
          )}
          {folder.ask !== null && (
            <button
              type="button"
              className="bear-side-ask"
              onClick={() => {
                onPage("session");
                folder.ask?.();
              }}
            >
              {navStrings.askIn(folder.name)}
            </button>
          )}
        </>
      )}
    </div>
  );
}
