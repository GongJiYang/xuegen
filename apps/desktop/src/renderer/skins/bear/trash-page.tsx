import type { ReactElement } from "react";
import type { TrashView } from "../../core/nav/use-trash.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
import { strings } from "../../core/strings.js";

export function TrashPage(props: {
  trash: TrashView;
  onRestored?: (() => void) | undefined;
}): ReactElement {
  const { trash, onRestored } = props;
  const restore = (file: string): void => {
    void trash.restore(file).then((ok) => {
      if (ok) onRestored?.();
    });
  };
  return (
    <div className="bear-sp bear-trash">
      <div className="bear-sp-inner">
        <header className="bear-sp-head">
          <b>{trashStrings.title}</b>
          <span className="bear-sp-sub">{trashStrings.intro}</span>
        </header>
        {trash.status === "error" ? (
          <p className="bear-sp-sub">{trashStrings.loadFailed(trash.error ?? "")}</p>
        ) : trash.status === "loading" ? (
          <p className="bear-sp-sub">{strings.panel.blockLoading}</p>
        ) : trash.entries.length === 0 ? (
          <p className="bear-sp-sub">{trashStrings.empty}</p>
        ) : (
          <ul className="bear-sp-sessions">
            {trash.entries.map((entry) => (
              <li key={entry.file} className="bear-sp-session">
                <span className="bear-sp-session-time">{trashStrings.daysLeft(entry.daysLeft)}</span>
                <span className="bear-sp-session-title">{entry.title}</span>
                {trash.errors[entry.file] !== undefined && (
                  <span className="bear-sp-trash-error">{trash.errors[entry.file]}</span>
                )}
                <button
                  type="button"
                  className="bear-sp-trash-restore bear-btn bear-btn-secondary"
                  disabled={trash.restoring === entry.file}
                  onClick={() => restore(entry.file)}
                >
                  {trashStrings.restore}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
