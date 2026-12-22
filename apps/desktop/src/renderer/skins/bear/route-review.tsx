import { useState, type ReactElement } from "react";
import type { RouteShape } from "@shared/route-draft.js";
import type { ReviewItem, RouteReviewView } from "../../core/route-import/review-view.js";
import { routeImportStrings as s } from "../../core/route-import/strings.js";
import type { RouteImport } from "../../core/route-import/use-route-import.js";

function NumberField({
  value,
  min,
  max,
  label,
  disabled,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  disabled: boolean;
  onCommit: (n: number) => void;
}): ReactElement {
  const [draft, setDraft] = useState(String(value));
  const [seen, setSeen] = useState(value);

  if (seen !== value) {
    setSeen(value);
    setDraft(String(value));
  }

  const commit = (): void => {
    const n = Number(draft);
    if (Number.isInteger(n) && n >= min && n <= max && n !== value) {
      onCommit(n);
      return;
    }
    setDraft(String(value));
  };

  return (
    <input
      type="number"
      className="bear-ri-num"
      aria-label={label}
      min={min}
      max={max}
      value={draft}
      disabled={disabled}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
      }}
    />
  );
}

function Value({
  item,
  shape,
  api,
}: {
  item: ReviewItem;
  shape: RouteShape;
  api: RouteImport;
}): ReactElement {
  const commit = (next: RouteShape): void => api.setShape(next);
  if (item.key === "cycleWeeks") {
    return (
      <>
        <NumberField
          value={shape.cycleWeeks}
          min={1}
          max={52}
          label={item.label}
          disabled={api.busy}
          onCommit={(n) => commit({ ...shape, cycleWeeks: n })}
        />{" "}
        {s.unitWeeks}
      </>
    );
  }
  if (item.key === "deepPerWeek") {
    return (
      <>
        {s.deepEvery}{" "}
        <NumberField
          value={shape.deepPerWeek}
          min={1}
          max={20}
          label={item.label}
          disabled={api.busy}
          onCommit={(n) => commit({ ...shape, deepPerWeek: n })}
        />{" "}
        {s.deepUnit}
      </>
    );
  }
  if (item.key === "recovery") {
    const recovery = shape.recovery;
    if (recovery === null) return <>{item.value}</>;
    return (
      <>
        {s.recoveryEvery}{" "}
        <NumberField
          value={recovery.every}
          min={1}
          max={12}
          label={item.label}
          disabled={api.busy}
          onCommit={(every) => commit({ ...shape, recovery: { every, weeks: recovery.weeks } })}
        />{" "}
        {s.recoveryAfter}{" "}
        <NumberField
          value={recovery.weeks}
          min={1}
          max={8}
          label={item.label}
          disabled={api.busy}
          onCommit={(weeks) => commit({ ...shape, recovery: { every: recovery.every, weeks } })}
        />{" "}
        {s.unitWeeks}
      </>
    );
  }
  return <>{item.value}</>;
}

function isChanged(line: string): boolean {
  return line !== s.diffNoRoute && !line.endsWith(s.diffSame("").trimStart());
}

function Column({ items, shape, api }: { items: ReviewItem[]; shape: RouteShape; api: RouteImport }): ReactElement {
  return (
    <div>
      {items.map((item) => (
        <div className="bear-ri-fi" data-key={item.key} key={item.key}>
          <span className="bear-ri-k">{item.label}</span>
          <span className="bear-ri-v">
            <Value item={item} shape={shape} api={api} />
          </span>
          <span className="bear-ri-src">{item.line ?? "—"}</span>
        </div>
      ))}
    </div>
  );
}

export function RouteReview({
  api,
  view,
  onClose,
}: {
  api: RouteImport;
  view: RouteReviewView;
  onClose: () => void;
}): ReactElement {
  return (
    <>
      {view.kept !== null && <p className="bear-ri-notice bear-card bear-card--sm bear-card--warn">{view.kept}</p>}
      <div className="bear-ri-found">
        <Column items={view.items.slice(0, 3)} shape={view.shape} api={api} />
        <Column items={view.items.slice(3)} shape={view.shape} api={api} />
      </div>
      <div className="bear-ri-diff">
        {view.diff.map((line, index) => (
          <div key={index}>
            <span className="bear-ri-k">{index === 0 ? s.diffTitle : ""}</span>
            <span data-chg={isChanged(line) ? "" : undefined}>{line}</span>
          </div>
        ))}
      </div>
      {view.notes.map((note) => (
        <p className="bear-ri-note-line" key={note}>
          {s.noteTitle}
          {note}
        </p>
      ))}
      {view.problems.length > 0 && (
        <p className="bear-ri-error" role="status">
          {s.problemTitle}
          {view.problems.join("；")}
        </p>
      )}
      {api.error !== null && <p className="bear-ri-error">{api.error}</p>}
      <div className="bear-ri-foot">
        {view.missed.length > 0 && (
          <span className="bear-ri-note">
            {s.missedTitle}
            {view.missed.join("；")}
          </span>
        )}
        <span className="bear-ri-grow" />
        {api.askText() !== null && (
          <button type="button" className="bear-btn bear-btn--md bear-btn-ghost" disabled={api.busy} onClick={() => api.reread()}>
            {s.reread}
          </button>
        )}
        <button type="button" className="bear-btn bear-btn--md bear-btn-secondary" disabled={api.busy} onClick={onClose}>
          {s.keep}
        </button>
        <button
          type="button"
          className="bear-btn bear-btn-primary bear-btn--md"
          disabled={!view.canAccept || api.busy}
          onClick={() => api.accept()}
        >
          {s.acceptFill}
        </button>
      </div>
    </>
  );
}
