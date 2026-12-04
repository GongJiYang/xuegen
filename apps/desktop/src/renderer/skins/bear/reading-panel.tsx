/**
 * Bear 阅读 panel.
 *
 * The 书房 (design `?d=shelf2`): 计划内 / 排队 / 计划外 books with progress, the
 * next blocks, and pending extracts. 文章与摘录 was removed with 渐进阅读
 * (12-03).
 */

import type { ReadingPanelProps } from "../contract.js";
import type { ShelfBookView } from "../../core/board/shelf-view.js";
import { ShelfOverviewBlock } from "./shelf-overview.js";
import { strings } from "../../core/strings.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";

/** One book of the 书房 section: progress, next blocks, core pages, extracts. */
function BookBlock({ book, onShelfCards }: { book: ShelfBookView; onShelfCards: ReadingPanelProps["onShelfCards"] }) {
  return (
    <div className="bear-shelf-book">
      <p className="bear-shelf-title">{book.title}</p>
      <div className="bear-shelf-bar" role="progressbar" aria-valuenow={book.position} aria-valuemax={book.total}>
        <i style={{ width: `${book.progress * 100}%` }} />
      </div>
      <p className="bear-shelf-meta">{book.meta}</p>
      {book.next !== null && <p className="bear-shelf-today">{book.next}</p>}
      {book.later.length > 0 && (
        <details className="bear-shelf-more">
          <summary>{strings.reading.shelfLater}</summary>
          {book.later.map((line) => (
            <p key={line} className="bear-shelf-meta">
              {line}
            </p>
          ))}
        </details>
      )}
      {book.coreRead.length > 0 && (
        <details className="bear-shelf-more">
          <summary>{strings.reading.shelfCore}</summary>
          {book.coreRead.map((row) => (
            <p key={`${row.date}-${row.pages}`} className="bear-shelf-meta">
              {strings.reading.shelfCoreLine(row.pages, row.label, row.date)}
            </p>
          ))}
          <p className="bear-shelf-meta">{strings.reading.shelfCoreNote}</p>
        </details>
      )}
      {book.extracts.length > 0 && (
        <>
          <details className="bear-shelf-more" open>
            <summary>{strings.reading.shelfExtracts(book.extracts.length, book.pending)}</summary>
            {book.extracts.map((extract, index) => (
              <p key={index} className="bear-shelf-ex">
                <b>p.{extract.page}</b> {extract.text}
                <span className={extract.carded === null ? "bear-shelf-pend" : undefined}>
                  {" "}
                  · {extract.carded === null ? strings.reading.shelfPending : strings.reading.shelfCarded(extract.carded)}
                </span>
              </p>
            ))}
          </details>
          <div className="bear-shelf-row">
            <span className="bear-shelf-meta">
              {book.pending > 0 ? strings.reading.shelfCardsHint : strings.reading.shelfCardsDone}
            </span>
            {book.pending > 0 && (
              <button
                type="button"
                className="bear-link bear-link-accent bear-shelf-cards"
                onClick={() => onShelfCards(book.slug)}
              >
                {strings.reading.shelfCards(book.pending)}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function ReadingPanel({ shelf, shelfOverview, onShelfCards, onViewDigest }: ReadingPanelProps) {
  const proxy = shelf.status === "ready" ? (shelf.value.proxy ?? []) : [];
  return (
    <section className="bear-read" aria-label={strings.tools.reading}>
      {shelfOverview !== undefined && <ShelfOverviewBlock panel={shelfOverview} onViewDigest={onViewDigest} />}
      {shelf.status === "loading" && <p className="bear-muted">{strings.today.loading}</p>}
      {shelf.status === "error" && <p role="alert">{shelf.message}</p>}
      {shelf.status === "ready" &&
        (shelf.value.planned !== null ||
          shelf.value.guided.length > 0 ||
          shelf.value.free !== null ||
          shelf.value.queue.length > 0 ||
          proxy.length > 0) && (
          <>
            {shelf.value.planned !== null && (
              <>
                <h3 className="bear-section">
                  <span>{strings.reading.shelfPlanned}</span>
                </h3>
                <BookBlock book={shelf.value.planned} onShelfCards={onShelfCards} />
              </>
            )}
            {shelf.value.guided.length > 0 && (
              <>
                <h3 className="bear-section">
                  <span>{strings.reading.shelfGuided}</span>
                  <span className="bear-section-count">{shelf.value.guided.length}</span>
                </h3>
                {shelf.value.guided.map((book) => (
                  <BookBlock key={book.slug} book={book} onShelfCards={onShelfCards} />
                ))}
              </>
            )}
            {shelf.value.queue.length > 0 && (
              <>
                <h3 className="bear-section">
                  <span>{strings.reading.shelfQueue}</span>
                  <span className="bear-section-count">{shelf.value.queue.length}</span>
                </h3>
                {shelf.value.queue.map((book) => (
                  <div key={book.slug} className="bear-shelf-q">
                    <p className="bear-shelf-title">{book.title}</p>
                    <p className="bear-shelf-meta">
                      {strings.reading.shelfQueued(book.total, book.after, book.end)}
                    </p>
                  </div>
                ))}
              </>
            )}
            {proxy.length > 0 && (
              <>
                <h3 className="bear-section">
                  <span>{shelfReadingStrings.dialogProxy}</span>
                  <span className="bear-section-count">{proxy.length}</span>
                </h3>
                {proxy.map((book) => (
                  <div key={book.slug} className="bear-shelf-q">
                    <p className="bear-shelf-title">
                      {book.title}{" "}
                      <span className="bear-cp-tag is-proxy">{shelfReadingStrings.modes.proxy}</span>
                    </p>
                    <p className="bear-shelf-meta">{book.meta}</p>
                    {book.lastDigest !== null && onViewDigest !== undefined && (
                      <button
                        type="button"
                        className="bear-link bear-link-accent"
                        onClick={() => onViewDigest(book.slug, book.short, book.lastDigest as number)}
                      >
                        {shelfReadingStrings.viewDigestArrow}
                      </button>
                    )}
                  </div>
                ))}
              </>
            )}
            <h3 className="bear-section">
              <span>{strings.reading.shelfFree}</span>
            </h3>
            {shelf.value.free !== null ? (
              <BookBlock book={shelf.value.free} onShelfCards={onShelfCards} />
            ) : (
              <p className="bear-shelf-meta">{strings.reading.shelfFreeEmpty}</p>
            )}
          </>
        )}
    </section>
  );
}
