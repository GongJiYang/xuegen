/**
 * Bear 书房「这周每天读多少页」（shelf-pacing-1130 ①）：7 根叠起来的小柱，虚线是每天上限。
 *
 * One bar per day; each bar is a stack of the books read that day (colour follows the
 * book, not its rank) with the day's page count on top. The dashed line is the daily
 * cap; the part above it gets a hatch (`overAt`). The week's total ("这周共读 73 页：…") is
 * printed above the chart, and the list under it always shows what was read each day;
 * clicking a bar only highlights its row. Wording comes from
 * `core/shelf-week/strings.ts` via the view model; styles use Bear tokens only.
 */

import { useState } from "react";
import type { ShelfWeekView } from "../../core/shelf-week/view.js";

export function ShelfWeekStrip({ view }: { view: ShelfWeekView }) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className="bear-swk">
      <p className="bear-swk-sum">{view.summary}</p>
      <div className="bear-swk-plot" role="group" aria-label={view.summary}>
        <span className="bear-swk-cap" style={{ bottom: `calc(${view.capAt} * 0.72px)` }}>
          <span>{view.capText}</span>
        </span>
        {view.bars.map((bar) => (
          <button
            key={bar.date}
            type="button"
            className="bear-swk-col"
            aria-label={bar.detail}
            aria-pressed={picked === bar.date}
            onClick={() => setPicked((now) => (now === bar.date ? null : bar.date))}
          >
            <span className="bear-swk-n">{bar.total > 0 ? bar.total : ""}</span>
            <span className="bear-swk-stack" style={{ height: `calc(${bar.height} * 0.72px)` }}>
              {bar.segments.map((seg, i) => (
                <i key={`${seg.slug}-${i}`} className={`is-c${seg.color}`} style={{ flexGrow: seg.pages }} />
              ))}
              {bar.overAt > 0 && (
                <span className="bear-swk-over" style={{ height: `${bar.overAt * 100}%` }} aria-hidden="true" />
              )}
            </span>
          </button>
        ))}
      </div>
      <div className="bear-swk-days" aria-hidden="true">
        {view.bars.map((bar) => (
          <span key={bar.date} className={bar.today ? "is-today" : undefined}>
            {bar.label}
          </span>
        ))}
      </div>
      <ul className="bear-swk-legend">
        {view.legend.map((item) => (
          <li key={item.color}>
            <i className={`is-c${item.color}`} />
            {item.text}
          </li>
        ))}
      </ul>
      <ol className="bear-swk-list">
        {view.days.map((day) => (
          <li key={day.date} data-today={day.today ? "" : undefined} data-picked={picked === day.date ? "" : undefined}>
            <b>{day.label}</b>
            <span className="bear-swk-list-n">{day.total}</span>
            <span className="bear-swk-list-books">
              {day.books.map((book) => (
                <span key={book.short}>
                  <i className={`is-c${book.color}`} />
                  {book.short} {book.pages}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
