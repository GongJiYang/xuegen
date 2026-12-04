/**
 * The 书房 dialog's whole-book progress table (design batch6-shelf ④ 6–8; the
 * summary and the switcher redrawn 11-30, shelf-overview-1130 方案 B).
 *
 * Top to bottom: the boxed 按书 switcher → title + target → the 三行对照 (one row
 * per kind of reading: label, a short bar or a row of chips, one sentence) → one
 * row per `## 分段` section (folded to today and the next six) → the 这本不读
 * rows. Bars and chips are `aria-hidden`: the sentence next to them says it in
 * words. Shown only in the dialog (the CSS hides it in the 380px drawer).
 */

import { Fragment, useState } from "react";
import { RadioGroup } from "radix-ui";
import type { ShelfOverviewPanel, ShelfOverviewProps } from "../../core/shelf-overview/panel.js";
import type {
  OverviewCell,
  OverviewSummary,
  ShelfOverviewView,
  SummaryBar,
  ChipState,
} from "../../core/shelf-overview/view.js";
import { shelfOverviewStrings as s } from "../../core/shelf-overview/strings.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { strings } from "../../core/strings.js";

function Cell({
  column,
  cell,
  view,
  onViewDigest,
}: {
  column: "lecture" | "after" | "self";
  cell: OverviewCell;
  view: ShelfOverviewView;
  onViewDigest?: ShelfOverviewProps["onViewDigest"];
}) {
  return (
    <td className={`bear-shov-${column}`}>
      <span className={`bear-shov-cell is-${cell.tone}`}>{cell.text}</span>
      {cell.note !== null && <small className="bear-shov-note">{cell.note}</small>}
      {cell.digest !== undefined && onViewDigest !== undefined && (
        <>
          {" "}
          <button
            type="button"
            className="bear-link bear-link-accent"
            onClick={() => onViewDigest(view.slug, view.short, cell.digest as number)}
          >
            {shelfReadingStrings.digestView}
          </button>
        </>
      )}
    </td>
  );
}

function Bar({ bar }: { bar: SummaryBar }) {
  return (
    <span className="bear-shov-bar" aria-hidden="true">
      {bar.done > 0 && <i className="is-done" style={{ width: `${bar.done}%` }} />}
      {bar.today !== null && <i className="is-today" style={{ left: `${bar.done}%`, width: `${bar.today}%` }} />}
    </span>
  );
}

function Chips({ chips }: { chips: ChipState[] }) {
  return (
    <span className="bear-shov-chips" aria-hidden="true">
      {chips.map((chip, index) => (
        <i key={index} className={`is-${chip}`} />
      ))}
    </span>
  );
}

function Summary({ rows }: { rows: OverviewSummary[] }) {
  return (
    <div className="bear-shov-sum">
      {rows.map((row) => (
        <Fragment key={row.kind}>
          <span className="bear-shov-sum-label">{row.label}</span>
          {row.bar !== null ? <Bar bar={row.bar} /> : row.chips !== null ? <Chips chips={row.chips} /> : <span />}
          <p className="bear-shov-sum-text">
            {row.text}
            {row.note !== null && <span className="bear-shov-sum-note">{` · ${row.note}`}</span>}
          </p>
        </Fragment>
      ))}
    </div>
  );
}

/** One book's summary, table and 这本不读 rows; mounted with `key={slug}` so the fold resets on a book change. */
function BookOverview({
  view,
  onViewDigest,
}: {
  view: ShelfOverviewView;
  onViewDigest?: ShelfOverviewProps["onViewDigest"];
}) {
  const [expanded, setExpanded] = useState(false);
  const rows = expanded ? view.rows : view.rows.filter((row) => !row.folded);
  return (
    <>
      <p className="bear-shov-title">
        <b>{view.title}</b>
        <span className="bear-shov-meta">{view.meta}</span>
      </p>
      <Summary rows={view.summary} />
      <table className="bear-shov-table">
        <thead>
          <tr>
            {view.columns.map((column, index) => (
              <th
                key={column}
                scope="col"
                className={index === 0 ? "bear-shov-c-title" : index === 1 ? "bear-shov-c-pg" : undefined}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              className={
                [row.current && "is-current", row.chapterStart && "is-chapter"].filter(Boolean).join(" ") || undefined
              }
            >
              <td>{row.title}</td>
              <td className="bear-shov-pg">{row.pages}</td>
              {row.lecture !== null && <Cell column="lecture" cell={row.lecture} view={view} onViewDigest={onViewDigest} />}
              {row.after !== null && <Cell column="after" cell={row.after} view={view} onViewDigest={onViewDigest} />}
              {row.self !== null && <Cell column="self" cell={row.self} view={view} onViewDigest={onViewDigest} />}
            </tr>
          ))}
        </tbody>
      </table>
      {view.foldLabel !== null && (
        <div className="bear-shov-fold">
          <span>{view.foldLabel}</span>
          <button
            type="button"
            className="bear-link bear-link-accent"
            aria-expanded={expanded}
            onClick={() => setExpanded((now) => !now)}
          >
            {expanded ? s.collapse : s.expand}
          </button>
        </div>
      )}
      {view.skips.length > 0 && (
        <table className="bear-shov-table bear-shov-skips">
          <tbody>
            {view.skips.map((skip) => (
              <tr key={skip.title}>
                <td className="bear-shov-c-title">{skip.title}</td>
                <td className="bear-shov-pg bear-shov-c-pg">{skip.pages}</td>
                <td colSpan={Math.max(1, view.columns.length - 2)}>{skip.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export function ShelfOverviewBlock({
  panel,
  onViewDigest,
}: {
  panel: ShelfOverviewPanel;
  onViewDigest?: ShelfOverviewProps["onViewDigest"];
}) {
  const { view } = panel;
  return (
    <section className="bear-shov" aria-label={strings.panel.blockShelf}>
      {panel.tabs.length > 0 && (
        <RadioGroup.Root
          className="bear-shov-tabs"
          value={panel.selected ?? ""}
          orientation="horizontal"
          aria-label={s.pick}
          onValueChange={panel.onSelect}
        >
          {panel.tabs.map((tab) => (
            <RadioGroup.Item key={tab.slug} value={tab.slug} className="bear-shov-tab">
              {tab.label}
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      )}
      {view.status === "loading" && <p className="bear-muted">{strings.today.loading}</p>}
      {view.status === "error" && <p role="alert">{view.message}</p>}
      {view.status === "ready" && view.value !== null && (
        <BookOverview key={view.value.slug} view={view.value} onViewDigest={onViewDigest} />
      )}
    </section>
  );
}
