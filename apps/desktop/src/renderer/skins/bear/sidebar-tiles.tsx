import type { ReactElement } from "react";
import type { Folder } from "../../core/nav/folders.js";
import { navStrings } from "../../core/nav/strings.js";
import { RailTip } from "./sidebar-item.js";

function tileTitle(folder: Folder): string {
  if (folder.today === null) return folder.name;
  const { when, date, label } = folder.today;
  const prefix = when === "today" ? navStrings.todayRow : when === "tomorrow" ? navStrings.tomorrowRow : when === "learning" ? navStrings.learningRow : (date ?? "").slice(5);
  return `${folder.name} · ${[prefix, label].filter((part) => part !== "").join(" ")}`;
}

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
        const title = tileTitle(folder);
        return (
          <RailTip key={folder.key} label={title}>
            <button
              type="button"
              className={"bear-side-subtile" + (active ? " is-on" : "")}
              aria-current={active ? "page" : undefined}
              aria-label={title}
              onClick={() => open(folder)}
            >
              {Array.from(folder.name)[0]}
              {folder.dot === "today" && <span className="bear-side-subtile-dot" aria-hidden="true" />}
            </button>
          </RailTip>
        );
      })}
    </>
  );
}
