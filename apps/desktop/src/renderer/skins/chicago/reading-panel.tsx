/**
 * Chicago 阅读 window body.
 *
 * The 书房: the planned and free books, their extracts, and the 「做成卡」 action.
 * 文章与摘录 / 阅读队列已随渐进阅读撤掉（12-03）。
 */

import type { ReadingPanelProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { Failed, Loading } from "./panel-shared.js";

export function ReadingPanel({ shelf, onShelfCards }: ReadingPanelProps) {
  return (
    <div className="chicago-pane-inner">
      {shelf.status === "loading" && <Loading />}
      {shelf.status === "error" && <Failed message={shelf.message} />}
      {shelf.status === "ready" && (
        <div>
          {[shelf.value.planned, shelf.value.free].map(
            (book) =>
              book !== null && (
                <div className="chicago-it" key={book.slug}>
                  <div className="chicago-it-meta">
                    <span>{book.title}</span>
                  </div>
                  <div className="chicago-small">{book.meta}</div>
                  {book.next !== null && <div className="chicago-small">{book.next}</div>}
                  {book.extracts.length > 0 && (
                    <ul>
                      {book.extracts.map((extract, index) => (
                        <li key={index} className="chicago-small">
                          p.{extract.page} {extract.text} ·{" "}
                          {extract.carded === null
                            ? strings.reading.shelfPending
                            : strings.reading.shelfCarded(extract.carded)}
                        </li>
                      ))}
                    </ul>
                  )}
                  {book.pending > 0 && (
                    <div className="chicago-row-btns">
                      <button type="button" className="chicago-btn" onClick={() => onShelfCards(book.slug)}>
                        {strings.reading.shelfCards(book.pending)}
                      </button>
                    </div>
                  )}
                </div>
              ),
          )}
          {shelf.value.queue.map((book) => (
            <div className="chicago-it" key={book.slug}>
              <div className="chicago-it-meta">
                <span>{book.title}</span>
              </div>
              <div className="chicago-small">
                {strings.reading.shelfQueued(book.total, book.after, book.end)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
