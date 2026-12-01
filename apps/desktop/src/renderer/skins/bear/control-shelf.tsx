// Bear 总控 「书房」 block pieces: the reading list, 已登记没排, 加一本书 and 设目标日期.

import { useState, type KeyboardEvent } from "react";
import { RadioGroup } from "radix-ui";
import type { ControlPanelProps } from "../contract.js";
import type { ShelfRow, UnplannedMaterial } from "../../core/board/panel.js";
import { strings } from "../../core/strings.js";
import { shelfDraftStrings } from "../../core/shelf-draft/strings.js";
import {
  addBookPrompt,
  changeModePrompt,
  pausePrompt,
  resumePrompt,
  setTargetPrompt,
} from "../../core/board/control-prompts.js";

export function ShelfList({ rows, onAsk }: { rows: ShelfRow[] | null; onAsk: ControlPanelProps["onAsk"] }) {
  if (rows === null) return <p className="bear-cp-meta">{strings.panel.blockLoading}</p>;
  if (rows.length === 0) return <p className="bear-cp-meta">{strings.panel.shelfEmpty}</p>;
  return (
    <>
      {rows.map((row) => {
        const book = { slug: row.slug, short: row.short };
        return (
          <div key={`${row.kind}-${row.slug}`} className="bear-cp-row">
            <p className="bear-cp-name">
              {row.short}
              <span className="bear-cp-tag">{strings.panel.shelfModes[row.mode]}</span>
              <span className="bear-cp-num">
                {row.done} / {row.total} {row.unit}
              </span>
            </p>
            <p className={`bear-cp-meta${row.warn ? " is-warn" : ""}`}>{row.meta}</p>
            {row.kind === "book" && (
              <div className="bear-cp-acts">
                <button
                  type="button"
                  className="bear-cp-link"
                  onClick={() => onAsk(row.status === "paused" ? resumePrompt(book) : pausePrompt(book))}
                >
                  {row.status === "paused" ? strings.panel.bookResume : strings.panel.bookPause}
                </button>
                <ModeMenu book={book} mode={row.mode} onAsk={onAsk} />
                <TargetEditor book={book} target={row.target} onAsk={onAsk} />
              </div>
            )}
          </div>
        );
      })}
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

/** 改读法（设计稿 shelf-pacing-1130 ⑤）：就地展开三选一的小选单，点「好」才发话给总控。 */
type ModeChoice = "self" | "guide" | "pace";

function ModeMenu({
  book,
  mode,
  onAsk,
}: {
  book: { slug: string; short: string };
  mode: ShelfRow["mode"];
  onAsk: ControlPanelProps["onAsk"];
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<ModeChoice>(mode === "guide" ? "guide" : "self");
  const m = shelfDraftStrings.mode;
  if (!open) {
    return (
      <button type="button" className="bear-cp-link" onClick={() => setOpen(true)}>
        {strings.panel.bookMode}
      </button>
    );
  }
  return (
    <span
      className="bear-cp-mode"
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <RadioGroup.Root
        className="bear-cp-mode-list"
        value={choice}
        onValueChange={(value) => setChoice(value as ModeChoice)}
        aria-label={m.title}
      >
        {(["self", "guide", "pace"] as const).map((key) => (
          <RadioGroup.Item key={key} value={key} className="bear-draft-choice">
            <span className="bear-draft-dot" aria-hidden="true" />
            <span className="bear-draft-choice-text">
              <b>{m.options[key].title}</b>
              <small>{m.options[key].hint}</small>
            </span>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
      <span className="bear-cp-mode-acts">
        <button
          type="button"
          className="bear-btn-primary"
          onClick={() => {
            setOpen(false);
            onAsk(changeModePrompt(book, choice));
          }}
        >
          {m.ok}
        </button>
        <button type="button" className="bear-cp-link" onClick={() => setOpen(false)}>
          {m.cancel}
        </button>
      </span>
    </span>
  );
}

/** 加一本书（设计稿 shelf-pacing-1130 ②）：只填三样——书、读法、目标日期。 */
export function AddBook({ onAsk }: { onAsk: ControlPanelProps["onAsk"] }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<"self" | "guide">("self");
  const [target, setTarget] = useState("");
  const [error, setError] = useState<string | null>(null);
  const f = shelfDraftStrings.form;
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
    // A pasted PDF path suggests the file's own name instead of the whole path.
    const stem = /\.pdf$/i.test(name) ? (name.split(/[\\/]/).pop() ?? name).replace(/\.pdf$/i, "") : name;
    const slug =
      stem
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40) || "book";
    onAsk(addBookPrompt({ title: name, slug, mode, target: date === "" ? null : date }));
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
            {(["self", "guide"] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={mode === value ? "is-on" : ""}
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
              >
                {f.modes[value]}
              </button>
            ))}
          </span>
          <small>{f.modeHint}</small>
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
          {f.send}
        </button>
        <button type="button" className="bear-cp-link" onClick={close}>
          {f.cancel}
        </button>
      </p>
    </div>
  );
}

/** 设目标日期: a small date field under the book row. Only sends to 总控 once the date is valid. */
function TargetEditor({
  book,
  target,
  onAsk,
}: {
  book: { slug: string; short: string };
  target: string | null;
  onAsk: ControlPanelProps["onAsk"];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(target ?? "");
  const [error, setError] = useState<string | null>(null);
  if (!open) {
    return (
      <button type="button" className="bear-cp-link" onClick={() => setOpen(true)}>
        {target === null ? strings.panel.bookTarget : strings.panel.bookTargetChange}
      </button>
    );
  }
  const submit = (): void => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft) || Number.isNaN(Date.parse(draft))) {
      setError(strings.panel.targetInvalid);
      return;
    }
    setError(null);
    setOpen(false);
    onAsk(setTargetPrompt(book, draft));
  };
  return (
    <span className="bear-cp-target">
      <input
        className="bear-cp-input"
        placeholder="2027-01-15"
        value={draft}
        aria-label={strings.panel.targetLabel(book.short)}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") submit();
          if (event.key === "Escape") setOpen(false);
        }}
      />
      <button type="button" className="bear-cp-link" onClick={submit}>
        {strings.panel.targetSave}
      </button>
      {target !== null && (
        <button
          type="button"
          className="bear-cp-link"
          onClick={() => {
            setOpen(false);
            onAsk(setTargetPrompt(book, null));
          }}
        >
          {strings.panel.targetClear}
        </button>
      )}
      {error !== null && (
        <span role="alert" className="bear-cp-meta is-warn">
          {error}
        </span>
      )}
    </span>
  );
}
