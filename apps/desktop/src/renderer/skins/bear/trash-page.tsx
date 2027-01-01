import type { ReactElement } from "react";
import type { TrashView } from "../../core/nav/use-trash.js";
import type { CanvasTrashView } from "../../core/canvas/use-canvas-trash.js";
import type { SubjectTrashView } from "../../core/nav/subject-trash.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
import { strings } from "../../core/strings.js";

export function TrashPage(props: {
  trash: TrashView;
  canvases?: CanvasTrashView;
  subjects?: SubjectTrashView;
  onRestored?: (() => void) | undefined;
  onOpenCanvas?: ((id: string) => void) | undefined;
}): ReactElement {
  const { trash, canvases, subjects, onRestored, onOpenCanvas } = props;
  const restore = (file: string): void => {
    void trash.restore(file).then((ok) => {
      if (ok) onRestored?.();
    });
  };
  const restoreCanvas = (id: string): void => {
    void canvases?.restore(id).then((restored) => {
      if (restored === null) return;
      onRestored?.();
      onOpenCanvas?.(restored);
    });
  };
  const restoreSubject = (id: string): void => {
    void subjects?.restore(id).then((ok) => {
      if (ok) onRestored?.();
    });
  };
  const hasSubjects = subjects !== undefined && subjects.entries.length > 0;
  const hasSessions = trash.entries.length > 0;
  const hasCanvases = canvases !== undefined && canvases.entries.length > 0;
  const multiple = Number(hasSubjects) + Number(hasSessions) + Number(hasCanvases) > 1;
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
        ) : (
          <>
            {hasSubjects && subjects !== undefined && (
              <section className="bear-trash-group">
                <header className="bear-sp-head bear-trash-group-head">
                  <b>{trashStrings.subjectsGroup}</b>
                  <span className="bear-sp-sub">{trashStrings.subjectsNote}</span>
                </header>
                <ul className="bear-sp-sessions">
                  {subjects.entries.map((entry) => (
                    <li key={entry.id} className="bear-sp-session">
                      <span className="bear-sp-session-title">{entry.title}</span>
                      <span className="bear-sp-session-time">{entry.at.slice(0, 10)}</span>
                      {subjects.errors[entry.id] !== undefined && (
                        <span className="bear-sp-trash-error">{subjects.errors[entry.id]}</span>
                      )}
                      <button
                        type="button"
                        className="bear-sp-trash-restore bear-btn bear-btn-secondary"
                        disabled={subjects.restoring === entry.id}
                        onClick={() => restoreSubject(entry.id)}
                      >
                        {trashStrings.restore}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {hasSessions && (
              <section className="bear-trash-group">
                {multiple && (
                  <header className="bear-sp-head bear-trash-group-head">
                    <b>{trashStrings.sessionsGroup}</b>
                  </header>
                )}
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
              </section>
            )}
            {!hasSubjects && !hasSessions && !hasCanvases && <p className="bear-sp-sub">{trashStrings.empty}</p>}
          </>
        )}
        {hasCanvases && (
          <section className="bear-trash-group">
            <header className="bear-sp-head bear-trash-group-head">
              <b>{canvasStrings.trashTitle}</b>
              <span className="bear-sp-sub">{canvasStrings.trashNote}</span>
            </header>
            <ul className="bear-sp-sessions">
              {canvases.entries.map((entry) => (
                <li key={entry.id} className="bear-sp-session">
                  <span className="bear-sp-session-title">
                    {entry.title === "" ? canvasStrings.untitled : entry.title}
                  </span>
                  {canvases.errors[entry.id] !== undefined && (
                    <span className="bear-sp-trash-error">{canvases.errors[entry.id]}</span>
                  )}
                  <button
                    type="button"
                    className="bear-sp-trash-restore bear-btn bear-btn-secondary"
                    disabled={canvases.restoring === entry.id}
                    onClick={() => restoreCanvas(entry.id)}
                  >
                    {canvasStrings.trashRestore}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
