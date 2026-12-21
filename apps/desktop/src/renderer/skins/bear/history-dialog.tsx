/**
 * Bear 「改动记录」 dialog (`history-1118.html` B/C): every change 学根 made,
 * grouped by local day. Only the newest change of each course is undoable, and
 * 撤销 asks first with 「取消」 focused. Minor / manual changes sit in folds;
 * a blocked row explains itself only on hover.
 */

import { useState } from "react";
import { AlertDialog as RadixAlert, Dialog as RadixDialog } from "radix-ui";
import { historyStrings } from "../../core/history/strings.js";
import type { HistoryProps, HistoryRow } from "../../core/history/view.js";

interface RowProps {
  row: HistoryRow;
  history: HistoryProps;
  onAskUndo(row: HistoryRow): void;
}

function HistoryRowView({ row, history, onAskUndo }: RowProps) {
  const pending = history.pending !== null && row.ids.includes(history.pending);
  const undone = row.ids.some((entry) => history.undone.includes(entry));
  const error = row.ids.map((entry) => history.errors[entry]).find((value) => value !== undefined);
  return (
    <div className="bear-hist-row">
      <span className="bear-hist-time">{row.time}</span>
      <span className="bear-hist-main">
        <span className="bear-hist-title">{row.title}</span>
        {row.note !== "" && <span className="bear-hist-note">{row.note}</span>}
        {row.hint !== "" && <span className="bear-hist-hint">{row.hint}</span>}
      </span>
      <span className="bear-hist-act">
        {error !== undefined ? (
          <span className="bear-hist-error">{error}</span>
        ) : pending ? (
          <span className="bear-hist-gray">{historyStrings.undoing}</span>
        ) : undone ? (
          <span className="bear-hist-gray">{historyStrings.undone}</span>
        ) : row.undoable ? (
          <button type="button" className="bear-link" onClick={() => onAskUndo(row)}>
            {historyStrings.undo}
          </button>
        ) : null}
      </span>
    </div>
  );
}

function Rows({
  rows,
  history,
  onAskUndo,
}: {
  rows: HistoryRow[];
  history: HistoryProps;
  onAskUndo(row: HistoryRow): void;
}) {
  return (
    <>
      {rows.map((row) => (
        <HistoryRowView key={row.ids.join(",")} row={row} history={history} onAskUndo={onAskUndo} />
      ))}
    </>
  );
}

export function HistoryDialog({ history }: { history: HistoryProps }) {
  const [confirm, setConfirm] = useState<HistoryRow | null>(null);
  const caption = history.long ? historyStrings.captionLong : historyStrings.caption;
  const yes = confirm === null ? null : history.confirmFor(confirm);

  return (
    <>
      <RadixDialog.Root open={history.open} onOpenChange={history.onOpenChange}>
        <RadixDialog.Portal>
          <RadixDialog.Overlay className="bear-dlg-overlay" />
          <RadixDialog.Content className="bear-dlg bear-hist">
            <div className="bear-dlg-top">
              <RadixDialog.Title className="bear-dlg-title">{historyStrings.title}</RadixDialog.Title>
              <span className="bear-hist-cap">{caption}</span>
              <RadixDialog.Close asChild>
                <button type="button" className="bear-link">
                  {historyStrings.close}
                </button>
              </RadixDialog.Close>
            </div>
            {history.status === "loading" ? (
              <p className="bear-hist-note">{historyStrings.loading}</p>
            ) : history.status === "error" ? (
              <p className="bear-hist-error" role="status">
                {history.loadError}
              </p>
            ) : (
              <div className="bear-hist-body">
                {history.days.length === 0 && <p className="bear-hist-note">{historyStrings.empty}</p>}
                {history.days.map((day) => (
                  <section key={day.date} className="bear-hist-day">
                    <h4 className="bear-hist-daytitle">{day.label}</h4>
                    <Rows rows={day.rows} history={history} onAskUndo={setConfirm} />
                    {day.minor.map((group) => (
                      <details key={group.label} className="bear-hist-fold">
                        <summary>▸ {group.label}</summary>
                        <Rows rows={group.rows} history={history} onAskUndo={setConfirm} />
                      </details>
                    ))}
                  </section>
                ))}
                {history.manual.length > 0 && (
                  <details className="bear-hist-fold bear-hist-manual">
                    <summary>{historyStrings.manual(history.manual.length)}</summary>
                    <Rows rows={history.manual} history={history} onAskUndo={setConfirm} />
                  </details>
                )}
                {history.canMore && (
                  <button type="button" className="bear-link bear-link--inherit bear-hist-more" onClick={history.onMore}>
                    {historyStrings.more}
                  </button>
                )}
              </div>
            )}
          </RadixDialog.Content>
        </RadixDialog.Portal>
      </RadixDialog.Root>
      <RadixAlert.Root open={confirm !== null} onOpenChange={(next) => !next && setConfirm(null)}>
        <RadixAlert.Portal>
          <RadixAlert.Overlay className="bear-dlg-overlay" />
          <RadixAlert.Content className="bear-dlg bear-hist-confirm">
            <RadixAlert.Title className="bear-dlg-title">{yes?.title ?? ""}</RadixAlert.Title>
            {yes?.body.map((line) => (
              <p key={line} className="bear-hist-note">
                {line}
              </p>
            ))}
            <div className="bear-sr-actions">
              <RadixAlert.Cancel asChild>
                <button type="button" className="bear-btn bear-btn-ghost" autoFocus>
                  {historyStrings.cancel}
                </button>
              </RadixAlert.Cancel>
              <RadixAlert.Action asChild>
                <button
                  type="button"
                  className="bear-btn bear-btn-primary"
                  onClick={() => {
                    if (confirm !== null) history.onUndo(confirm);
                    setConfirm(null);
                  }}
                >
                  {historyStrings.confirm}
                </button>
              </RadixAlert.Action>
            </div>
          </RadixAlert.Content>
        </RadixAlert.Portal>
      </RadixAlert.Root>
    </>
  );
}
