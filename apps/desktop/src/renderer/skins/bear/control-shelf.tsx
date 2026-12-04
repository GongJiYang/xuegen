// Bear 总控 「书房」 block pieces: the reading list, 已登记没排, 加一本书 and 设目标日期.

import { useState, type KeyboardEvent } from "react";
import type { ControlPanelProps } from "../contract.js";
import type { CourseShelfRow, ShelfRow, UnplannedMaterial } from "../../core/board/panel.js";
import { strings } from "../../core/strings.js";
import { shelfDraftStrings } from "../../core/shelf-draft/strings.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { addBookPrompt, pausePrompt, resumePrompt, suggestBookSlug } from "../../core/board/control-prompts.js";
import { ModeMenu, TargetEditor } from "./control-shelf-acts.js";

export function ShelfList({
  rows,
  shelfCourse,
  onAsk,
  onSetMode,
  onSetCards,
  onViewDigest,
  onOpenBook,
}: {
  rows: ShelfRow[] | null;
  shelfCourse?: CourseShelfRow[] | null;
  onAsk: ControlPanelProps["onAsk"];
  onSetMode: ControlPanelProps["onSetMode"];
  onSetCards: ControlPanelProps["onSetCards"];
  onViewDigest?: ControlPanelProps["onViewDigest"];
  /** 主课教材书名点开书房弹框并选中这本（shelf-dialog-1204 ⑤）。 */
  onOpenBook?: (slug: string) => void;
}) {
  if (rows === null) return <p className="bear-cp-meta">{strings.panel.blockLoading}</p>;
  const s = shelfReadingStrings;
  const courseRows = shelfCourse ?? [];
  const hasCourse = courseRows.length > 0;
  return (
    <>
      {rows.length === 0 && !hasCourse && <p className="bear-cp-meta">{strings.panel.shelfEmpty}</p>}
      {rows.map((row) => {
        const book = { slug: row.slug, short: row.short };
        const lastDigest = row.lastDigest;
        return (
          <div key={`${row.kind}-${row.slug}`} className="bear-cp-row">
            <p className="bear-cp-name">
              {row.short}
              <span className={`bear-cp-tag${row.readMode === "proxy" ? " is-proxy" : ""}`}>
                {s.modes[row.readMode]}
              </span>
              <span className="bear-cp-num">{row.progress}</span>
            </p>
            <p className={`bear-cp-meta${row.warn ? " is-warn" : ""}`}>{row.meta}</p>
            {row.kind === "book" && (
              <div className="bear-cp-acts">
                {row.readMode === "proxy" && lastDigest !== null && (
                  <button
                    type="button"
                    className="bear-cp-link"
                    onClick={() => onViewDigest?.(row.slug, row.short, lastDigest)}
                  >
                    {s.digestView}
                  </button>
                )}
                <button
                  type="button"
                  className="bear-cp-link"
                  onClick={() => onAsk(row.status === "paused" ? resumePrompt(book) : pausePrompt(book))}
                >
                  {row.status === "paused" ? strings.panel.bookResume : strings.panel.bookPause}
                </button>
                <ModeMenu book={book} mode={row.readMode} onAsk={onAsk} onSetMode={onSetMode} />
                <button
                  type="button"
                  className="bear-cp-link"
                  aria-pressed={row.cards === "on"}
                  onClick={() => onSetCards?.(row.slug, row.cards === "on" ? "off" : "on")}
                >
                  {s.cardsToggle(row.cards === "on")}
                </button>
                {row.readMode === "self" && <TargetEditor book={book} target={row.target} onAsk={onAsk} />}
              </div>
            )}
          </div>
        );
      })}
      {hasCourse && (
        <>
          <p className="bear-cp-sub">{s.courseHeading}</p>
          {courseRows.map((row) => (
            <div key={row.slug} className="bear-cp-row">
              <p className="bear-cp-name">
                {onOpenBook === undefined ? (
                  row.short
                ) : (
                  <button type="button" className="bear-link" onClick={() => onOpenBook(row.slug)}>
                    {row.short}
                  </button>
                )}
                <span className="bear-cp-meta">{row.meta}</span>
              </p>
            </div>
          ))}
        </>
      )}
    </>
  );
}

export function Unplanned({ items }: { items: UnplannedMaterial[] | null }) {
  if (items === null) return <p className="bear-cp-meta">{strings.panel.blockLoading}</p>;
  if (items.length === 0) return <p className="bear-cp-meta">{strings.panel.unplannedNone}</p>;
  return (
    <ul className="bear-cp-list">
      {items.map((item) => (
        <li key={`${item.subject}-${item.title}`}>
          <span>{item.title}</span>
          <span className="bear-cp-meta">{item.subjectTitle}</span>
        </li>
      ))}
    </ul>
  );
}

/** 加一本书（设计稿 reading-redesign-1203 ②）：书、读法、做卡、目标日期。 */
export function AddBook({ onAsk }: { onAsk: ControlPanelProps["onAsk"] }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<"self" | "proxy">("self");
  const [cards, setCards] = useState<"off" | "on">("off");
  const [target, setTarget] = useState("");
  const [error, setError] = useState<string | null>(null);
  const f = shelfDraftStrings.form;
  const r = shelfReadingStrings;
  const panel = strings.panel;
  if (!open) {
    return (
      <button type="button" className="bear-cp-link" onClick={() => setOpen(true)}>
        {panel.shelfAdd}
      </button>
    );
  }
  const close = (): void => {
    setOpen(false);
    setError(null);
  };
  const submit = (): void => {
    const name = title.trim();
    if (name === "") return setError(panel.addTitleMissing);
    const date = target.trim();
    if (date !== "" && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) {
      return setError(panel.targetInvalid);
    }
    // The slug is a suggestion; 总控 confirms the book (and its file name) before writing.
    const slug = suggestBookSlug(name);
    onAsk(addBookPrompt({ title: name, slug, mode, cards, target: date === "" ? null : date }));
    setOpen(false);
    setTitle("");
    setTarget("");
    setError(null);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter") submit();
    if (event.key === "Escape") close();
  };
  return (
    <div className="bear-cp-addbook" role="dialog" aria-label={f.title}>
      <p className="bear-cp-addbook-h">{f.title}</p>
      <div className="bear-cp-addbook-grid">
        <label htmlFor="bear-addbook-book">{f.book}</label>
        <input
          id="bear-addbook-book"
          className="bear-cp-input"
          placeholder={f.bookPlaceholder}
          value={title}
          autoFocus
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <span>{f.mode}</span>
        <span className="bear-cp-addbook-mode">
          <span className="bear-pb-seg">
            {(["self", "proxy"] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={mode === value ? "is-on" : ""}
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
              >
                {r.modes[value]}
              </button>
            ))}
          </span>
          <small>{mode === "proxy" ? r.formHintProxy : r.formHintSelf}</small>
        </span>
        <span>{r.formCards}</span>
        <span className="bear-pb-seg">
          {(["off", "on"] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={cards === value ? "is-on" : ""}
              aria-pressed={cards === value}
              onClick={() => setCards(value)}
            >
              {r.cardsWords[value]}
            </button>
          ))}
        </span>
        <label htmlFor="bear-addbook-target">{f.target}</label>
        <input
          id="bear-addbook-target"
          className="bear-cp-input"
          placeholder={f.targetPlaceholder}
          value={target}
          onChange={(event) => setTarget(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
      {error !== null && (
        <p role="alert" className="bear-cp-meta is-warn">
          {error}
        </p>
      )}
      <p className="bear-cp-addbook-acts">
        <button type="button" className="bear-btn-primary" onClick={submit}>
          {r.formSendBook}
        </button>
        <button type="button" className="bear-cp-link" onClick={close}>
          {f.cancel}
        </button>
      </p>
    </div>
  );
}
