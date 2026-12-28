import { useState, type DragEvent, type ReactElement } from "react";
import type { Folder, FolderToday } from "../../core/nav/folders.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { IconBook, IconChevron } from "./side-icons.js";

const SESSION_MIME = "text/x-xuegen-session";

/** 课程行的前缀：「今天」「明天」，或下一节那天（`MM-DD`）；`none` 行不加前缀。 */
function whenLabel(today: FolderToday): string {
  if (today.when === "today") return navStrings.todayRow;
  if (today.when === "tomorrow") return navStrings.tomorrowRow;
  if (today.when === "learning") return navStrings.learningRow;
  return (today.date ?? "").slice(5);
}

function customIdOf(folder: Folder): string | null {
  return folder.custom ? folder.key.slice("custom:".length) : null;
}

/** One 科目 folder: its head, today's lesson and recent sessions. */
export function FolderView(props: {
  folder: Folder;
  defaultOpen: boolean;
  onPage(page: NavPage): void;
  onPickSession(file: string): void;
  customApi: CustomFoldersApi;
  onOpenSubject?: ((id: string) => void) | undefined;
  subjectId?: string | null;
}): ReactElement {
  const { folder, defaultOpen, onPage, onPickSession, customApi } = props;
  const [open, setOpen] = useState(defaultOpen);
  const [showAll, setShowAll] = useState(false);
  const [drop, setDrop] = useState(false);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(folder.name);
  const id = customIdOf(folder);
  const subjectId = folder.key.startsWith("subject:") ? folder.key.slice("subject:".length) : null;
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
            className={
              "bear-side-item bear-side-folder-head" +
              (subjectId !== null && props.subjectId === subjectId ? " is-on" : "")
            }
            title={folder.name}
            onClick={() => {
              if (subjectId !== null && props.onOpenSubject !== undefined) {
                props.onOpenSubject(subjectId);
              } else {
                setOpen((value) => !value);
              }
            }}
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
            className="bear-menu-item bear-menu-item--sm"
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
            className="bear-menu-item bear-menu-item--sm"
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
                  {row.title}
                </>
              ) : (
                row.title
              )}
              {row.waiting === true && (
                <span className="bear-side-ask" aria-label={askStrings.waitingDot}>
                  {askStrings.waitingTag}
                </span>
              )}
              {row.busy && <span className="bear-side-pulse" aria-label={navStrings.busy} />}
            </button>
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
