import { Fragment, useState, type ReactElement } from "react";
import { Dialog as RadixDialog } from "radix-ui";
import { PRACTICE_OPTIONS, type FillDetail, type RouteFillView } from "../../core/route-import/fill-view.js";
import { routeImportStrings as s } from "../../core/route-import/strings.js";
import type { FillPhase, RouteFill } from "../../core/route-import/use-route-fill.js";

type Candidates = Extract<FillPhase, { step: "open" }>["candidates"];
type ShelfBook = { slug: string; title: string };

function SourcePicker({
  api,
  detail,
  candidates,
  onAskControl,
  onClose,
}: {
  api: RouteFill;
  detail: FillDetail;
  candidates: Candidates;
  onAskControl: ((text: string) => void) | null;
  onClose: () => void;
}): ReactElement {
  const [books, setBooks] = useState<ShelfBook[] | null>(null);
  const [seen, setSeen] = useState(detail.subject);

  if (seen !== detail.subject) {
    setSeen(detail.subject);
    setBooks(null);
  }

  return (
    <div className="bear-rf-fld">
      <p className="bear-rf-lb">{s.mainSource}</p>
      {candidates === "loading" && <p className="bear-rf-hint">{s.preparing}</p>}
      {candidates !== "loading" && "error" in candidates && (
        <p className="bear-ri-error">{candidates.error}</p>
      )}
      {candidates !== "loading" && !("error" in candidates) && (
        <>
          {candidates.empty !== null && <p className="bear-rf-hint">{candidates.empty}</p>}
          {candidates.rows.map((row) => (
            <button
              key={row.key}
              type="button"
              className="bear-rf-pick bear-card bear-card--sm bear-card--pick"
              aria-pressed={row.selected}
              disabled={api.busy}
              onClick={() => api.choose({ title: row.title, shelf: row.shelf, ref: row.ref })}
            >
              <i className="bear-rf-rd" />
              <b>{row.title}</b>
              <span className="bear-rf-meta">{row.tag}</span>
            </button>
          ))}
        </>
      )}
      <div className="bear-rf-more">
        <button
          type="button"
          className="bear-btn bear-btn--md bear-btn-secondary"
          onClick={() => {
            void api.shelfBooks().then((found) => setBooks(found));
          }}
        >
          {s.pickShelf}
        </button>
        {onAskControl !== null && (
          <button
            type="button"
            className="bear-btn bear-btn--md bear-btn-secondary"
            onClick={() => {
              onAskControl(s.uploadPrompt(detail.subject));
              onClose();
            }}
          >
            {s.uploadPdf}
          </button>
        )}
      </div>
      {books !== null &&
        books.map((book) => (
          <button
            key={book.slug}
            type="button"
            className="bear-rf-pick bear-card bear-card--sm bear-card--pick"
            aria-pressed={detail.material?.shelf === book.slug}
            onClick={() => {
              api.choose({ title: book.title, shelf: book.slug, ref: null });
              setBooks(null);
            }}
          >
            <i className="bear-rf-rd" />
            <b>{book.title}</b>
            <span className="bear-rf-meta" />
          </button>
        ))}
    </div>
  );
}

function OpenBody({
  api,
  view,
  candidates,
  onAskControl,
  onClose,
}: {
  api: RouteFill;
  view: RouteFillView;
  candidates: Candidates;
  onAskControl: ((text: string) => void) | null;
  onClose: () => void;
}): ReactElement {
  const detail = view.detail;
  return (
    <div className="bear-rf-body">
      <nav className="bear-rf-list" aria-label={s.fillTitle}>
        {view.groups.map((group) => (
          <Fragment key={group.key}>
            <p className="bear-rf-grp">{group.label}</p>
            {group.items.map((item) => (
              <button
                key={`${group.key}-${item.subject}`}
                type="button"
                className="bear-rf-row"
                aria-current={item.subject === detail?.subject ? "true" : undefined}
                onClick={() => api.select(item.subject)}
              >
                <span>{item.subject}</span>
                <small data-filled={item.filled ? "" : undefined}>{item.status}</small>
              </button>
            ))}
          </Fragment>
        ))}
        {view.kept !== null && (
          <>
            <p className="bear-rf-grp">{view.kept.label}</p>
            <div className="bear-rf-kept">
              <span>{view.kept.subjects}</span>
              <small>{view.kept.materials}</small>
            </div>
          </>
        )}
      </nav>
      <section className="bear-rf-form">
        {detail !== null && (
          <>
            <h3>{detail.subject}</h3>
            <p className="bear-rf-role">{detail.role}</p>
            <SourcePicker
              api={api}
              detail={detail}
              candidates={candidates}
              onAskControl={onAskControl}
              onClose={onClose}
            />
            <p className="bear-rf-lb">{s.practiceTitle}</p>
            <div className="bear-rf-seg" role="radiogroup" aria-label={s.practiceTitle}>
              {PRACTICE_OPTIONS.map((option) => (
                <button
                  key={option.value ?? "none"}
                  type="button"
                  role="radio"
                  aria-checked={api.practice === option.value}
                  disabled={api.busy}
                  onClick={() => api.setPractice(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="bear-rf-lb">{s.estimateTitle}</p>
            <p className="bear-rf-preview bear-card bear-card--fill">{detail.estimate}</p>
          </>
        )}
        {api.error !== null && <p className="bear-ri-error">{api.error}</p>}
      </section>
    </div>
  );
}

function OpenFoot({ api, view }: { api: RouteFill; view: RouteFillView }): ReactElement {
  const detail = view.detail;
  return (
    <div className="bear-ri-foot">
      <span className="bear-ri-note">{s.fillFoot}</span>
      <span className="bear-ri-grow" />
      <button
        type="button"
        className="bear-btn bear-btn--md bear-btn-ghost"
        disabled={!detail?.hasNext || api.busy}
        onClick={() => api.next()}
      >
        {s.skip}
      </button>
      <button
        type="button"
        className="bear-btn bear-btn--md bear-btn-secondary"
        disabled={!detail?.hasPrev || api.busy}
        onClick={() => api.prev()}
      >
        {s.prev}
      </button>
      <button
        type="button"
        className="bear-btn bear-btn--md bear-btn-secondary"
        disabled={!detail?.hasNext || api.busy}
        onClick={() => api.next()}
      >
        {s.next}
      </button>
      <button
        type="button"
        className="bear-btn bear-btn-primary bear-btn--md"
        disabled={!view.canWrite || api.busy}
        onClick={() => api.write()}
      >
        {view.writeLabel}
      </button>
    </div>
  );
}

export function RouteFillDialog({
  api,
  onClose,
  onAskControl,
}: {
  api: RouteFill;
  onClose: () => void;
  onAskControl: ((text: string) => void) | null;
}): ReactElement {
  const phase = api.phase;
  const view = phase.step === "open" ? phase.view : null;

  return (
    <RadixDialog.Root open onOpenChange={(next) => !next && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="bear-dlg-overlay" />
        <RadixDialog.Content
          className="bear-dlg bear-rf"
          data-step={phase.step}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <div className="bear-ri-head">
            <RadixDialog.Title className="bear-dlg-title">{s.fillTitle}</RadixDialog.Title>
            {view !== null && <span className="bear-ri-sub">{view.sub}</span>}
            <span className="bear-ri-grow" />
            <button type="button" className="bear-btn bear-btn--md bear-btn-ghost" onClick={onClose}>
              {s.close}
            </button>
          </div>
          {phase.step === "loading" && (
            <p className="bear-ri-prog" role="status">
              {s.preparing}
              <i />
            </p>
          )}
          {phase.step === "failed" && (
            <p className="bear-ri-error" role="status">
              {phase.message}
            </p>
          )}
          {phase.step === "written" && (
            <p className="bear-rf-written" role="status">
              {phase.line}
            </p>
          )}
          {phase.step === "open" && (
            <OpenBody
              api={api}
              view={phase.view}
              candidates={phase.candidates}
              onAskControl={onAskControl}
              onClose={onClose}
            />
          )}
          {phase.step === "written" ? (
            <div className="bear-ri-foot">
              <span className="bear-ri-grow" />
              <button type="button" className="bear-btn bear-btn-primary bear-btn--md" onClick={onClose}>
                {s.done}
              </button>
            </div>
          ) : phase.step === "open" ? (
            <OpenFoot api={api} view={phase.view} />
          ) : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
