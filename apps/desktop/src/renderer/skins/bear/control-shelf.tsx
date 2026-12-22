// Bear 总控 「书房」 block pieces: the reading list grouped by subject, 加一本书.

import { useContext, useState, type KeyboardEvent } from "react";
import type { ControlPanelProps } from "../contract.js";
import type { CourseShelfRow, ShelfRow, UnplannedMaterial } from "../../core/board/panel.js";
import { shelfGroups, type ShelfGroupItem } from "../../core/board/shelf-groups.js";
import { strings } from "../../core/strings.js";
import { shelfDraftStrings } from "../../core/shelf-draft/strings.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { bookStrings } from "../../core/shelf-book/strings.js";
import { addBookPrompt, suggestBookSlug } from "../../core/board/control-prompts.js";
import { ModeMenu } from "./control-shelf-acts.js";
import { ShellNavContext } from "./tiles-context.js";

/**
 * 书房页书单（shelf-1206 ①）：按科目分组，一本书一行——书名、一行状态、读法
 * 下拉、做卡开关。排期类动作（暂停 / 恢复 / 设目标日期）不在这里，改成「和总控说」。
 */
export function ShelfList({
  rows,
  shelfCourse,
  unplanned,
  subjects,
  onSetMode,
  onSetCards,
  onAsk,
  onViewDigest,
}: {
  rows: ShelfRow[] | null;
  shelfCourse?: CourseShelfRow[] | null;
  unplanned: UnplannedMaterial[] | null;
  subjects: { id: string; title: string }[] | null;
  onAsk: ControlPanelProps["onAsk"];
  onSetMode: ControlPanelProps["onSetMode"];
  onSetCards: ControlPanelProps["onSetCards"];
  onViewDigest?: ControlPanelProps["onViewDigest"];
}) {
  const nav = useContext(ShellNavContext);
  const s = shelfReadingStrings;
  if (rows === null || unplanned === null) return <p className="bear-cp-meta">{strings.panel.blockLoading}</p>;
  const groups = shelfGroups({ rows, courseRows: shelfCourse ?? [], unplanned, subjects });
  return (
    <>
      {groups.map((group) => {
        const id = group.id;
        return (
          <section key={id ?? "no-subject"} className="bear-shelf-group" aria-label={group.title}>
            <p className="bear-shelf-group-h">
              <b>{group.title}</b>
              {id !== null && nav !== null && (
                <button type="button" className="bear-link" onClick={() => nav.openSubject(id)}>
                  {s.subjectLink}
                </button>
              )}
            </p>
            <div className="bear-shelf-list bear-card bear-card--flush">
              {group.items.map((item) => (
                <ShelfLine
                  key={lineKey(item)}
                  item={item}
                  onAsk={onAsk}
                  onSetMode={onSetMode}
                  onSetCards={onSetCards}
                  onViewDigest={onViewDigest}
                />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

function lineKey(item: ShelfGroupItem): string {
  return item.kind === "unplanned" ? `unplanned-${item.item.subject}-${item.item.title}` : `${item.kind}-${item.row.slug}`;
}

/** 一本书一行：书名 + 一行状态，右边按种类放读法标签 / 下拉与做卡开关。 */
function ShelfLine({
  item,
  onAsk,
  onSetMode,
  onSetCards,
  onViewDigest,
}: {
  item: ShelfGroupItem;
  onAsk: ControlPanelProps["onAsk"];
  onSetMode: ControlPanelProps["onSetMode"];
  onSetCards: ControlPanelProps["onSetCards"];
  onViewDigest?: ControlPanelProps["onViewDigest"];
}) {
  const s = shelfReadingStrings;
  const nav = useContext(ShellNavContext);
  if (item.kind === "course") {
    return (
      <div className="bear-shelf-line">
        <span className="bear-shelf-nm">
          {item.row.title}
          <small>{item.row.meta}</small>
        </span>
        <span className="bear-cp-tag is-course">{s.modes.course}</span>
        {nav?.openBook && (
          <button
            type="button"
            className="bear-link bear-link--md bear-shelf-open"
            onClick={() => nav.openBook!(item.row.slug, item.row.short)}
          >
            {bookStrings.open}
          </button>
        )}
      </div>
    );
  }
  if (item.kind === "unplanned") {
    return (
      <div className="bear-shelf-line">
        <span className="bear-shelf-nm">
          {item.item.title}
          <small>{s.unplannedLine(item.item.role)}</small>
        </span>
      </div>
    );
  }
  const row = item.row;
  if (row.kind === "guide") {
    return (
      <div className="bear-shelf-line">
        <span className="bear-shelf-nm">
          {row.title}
          <small>{row.line}</small>
        </span>
        <span className="bear-cp-tag">{strings.cycle.auxTag}</span>
      </div>
    );
  }
  const lastDigest = row.lastDigest;
  return (
    <div className="bear-shelf-line">
      <span className="bear-shelf-nm">
        {row.title}
        <small>{row.line}</small>
      </span>
      {row.readMode === "proxy" && lastDigest !== null && (
        <button type="button" className="bear-link bear-link--md" onClick={() => onViewDigest?.(row.slug, row.short, lastDigest)}>
          {s.digestView}
        </button>
      )}
      <ModeMenu
        book={{ slug: row.slug, short: row.short }}
        mode={row.readMode}
        onAsk={onAsk}
        onSetMode={onSetMode}
        triggerLabel={s.modeTrigger(s.modes[row.readMode])}
        triggerClass={`bear-cp-tag bear-shelf-mode${row.readMode === "proxy" ? " is-proxy" : ""}`}
      />
      <button
        type="button"
        className="bear-shelf-cards"
        aria-pressed={row.cards === "on"}
        onClick={() => onSetCards?.(row.slug, row.cards === "on" ? "off" : "on")}
      >
        {s.cardsState(row.cards === "on")}
      </button>
      {nav?.openBook && (
        <button
          type="button"
          className="bear-link bear-link--md bear-shelf-open"
          onClick={() => nav.openBook!(row.slug, row.short)}
        >
          {bookStrings.open}
        </button>
      )}
    </div>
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
      <button type="button" className="bear-link" onClick={() => setOpen(true)}>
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
    <div className="bear-pop bear-cp-addbook" role="dialog" aria-label={f.title}>
      <p className="bear-cp-addbook-h">{f.title}</p>
      <div className="bear-cp-addbook-grid">
        <label htmlFor="bear-addbook-book">{f.book}</label>
        <input
          id="bear-addbook-book"
          className="bear-input bear-cp-input"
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
          className="bear-input bear-cp-input"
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
        <button type="button" className="bear-btn bear-btn-primary" onClick={submit}>
          {r.formSendBook}
        </button>
        <button type="button" className="bear-link" onClick={close}>
          {f.cancel}
        </button>
      </p>
    </div>
  );
}
