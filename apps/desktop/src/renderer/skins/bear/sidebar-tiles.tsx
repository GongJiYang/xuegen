import type { ReactElement } from "react";
import type { Folder } from "../../core/nav/folders.js";
import { navStrings } from "../../core/nav/strings.js";

/** The tile's hover / aria label: the subject, and its today / tomorrow / dated lesson. */
function tileTitle(folder: Folder): string {
  if (folder.today === null) return folder.name;
  const { when, date, label } = folder.today;
  const prefix = when === "today" ? navStrings.todayRow : when === "tomorrow" ? navStrings.tomorrowRow : when === "learning" ? navStrings.learningRow : (date ?? "").slice(5);
  return `${folder.name} · ${[prefix, label].filter((part) => part !== "").join(" ")}`;
}

/** 收起时窄栏里的科目首字方块（设计稿 12-06 ②「编」「离」）。 */
export function SubjectTiles(props: {
  folders: Folder[];
  subjectId?: string | null;
  onOpenSubject?: ((id: string) => void) | undefined;
  onToggle(): void;
}): ReactElement {
  const open = (folder: Folder): void => {
    if (folder.key.startsWith("subject:")) {
      props.onOpenSubject?.(folder.key.slice("subject:".length));
    } else {
      props.onToggle();
    }
  };
  return (
    <>
      <div className="bear-side-rsep" aria-hidden="true" />
      {props.folders.map((folder) => {
        const active =
          props.subjectId !== null &&
          props.subjectId !== undefined &&
          folder.key === `subject:${props.subjectId}`;
        return (
          <button
            key={folder.key}
            type="button"
            className={"bear-side-subtile" + (active ? " is-on" : "")}
            aria-current={active ? "page" : undefined}
            title={tileTitle(folder)}
            aria-label={tileTitle(folder)}
            onClick={() => open(folder)}
          >
            {Array.from(folder.name)[0]}
            {folder.dot === "today" && <span className="bear-side-subtile-dot" aria-hidden="true" />}
          </button>
        );
      })}
    </>
  );
}
