/**
 * Bare skin panels (part 1): the tool dock, the 今天 window, and the reading
 * tool window — all as plain semantic HTML.
 *
 * The reference skin. It exists so the contract test has a concrete
 * implementation of every new slot and so a fallback skin still shows the F2
 * features (without design). No styles, no motion. The progress panel is in
 * `progress-panel.tsx`, the remaining panels in `panels-more.tsx`.
 */

import type { ReadingPanelProps, TodayPanelProps, ToolDockProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { cycleHeadline } from "../../core/board/cycle-today.js";

export function ToolDock({ tools, active, onOpen, todayActive, onOpenToday }: ToolDockProps) {
  return (
    <nav data-slot="tool-dock" aria-label={strings.tools.dockLabel}>
      <ul>
        <li>
          <button
            type="button"
            aria-current={todayActive ? "true" : undefined}
            onClick={onOpenToday}
          >
            {strings.today.title}
          </button>
        </li>
        {tools.map((tool) => (
          <li key={tool.id}>
            <button
              type="button"
              aria-current={active === tool.id ? "true" : undefined}
              onClick={() => onOpen(tool.id)}
            >
              {tool.name}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function TodayPanel({
  todayPlan,
  tomorrowPlan,
  cards,
  resume,
  startedToday,
  onResume,
  agentReady,
  cycleToday,
  onOpenControl,
}: TodayPanelProps) {
  const cycleLine = cycleToday.status === "ready" ? cycleHeadline(cycleToday.value) : null;
  return (
    <section data-slot="today" aria-label={strings.today.title}>
      <h2>{strings.today.title}</h2>
      {cycleLine && <p data-slot="cycle-headline">{cycleLine}</p>}
      {onOpenControl && (
        <button type="button" onClick={onOpenControl}>
          {strings.control.open}
        </button>
      )}
      <dl>
        <dt>{strings.today.todayPlan}</dt>
        <dd>{todayPlan.length}</dd>
        <dt>{strings.today.cardsPending}</dt>
        <dd>{cards.status === "ready" ? cards.value.unsynced : "—"}</dd>
      </dl>
      {todayPlan.length > 0 && (
        <ul data-slot="today-plan">
          {todayPlan.map((item, index) => (
            <li key={index}>
              {item.label}：{item.detail}
            </li>
          ))}
        </ul>
      )}
      <h3>{strings.today.tomorrowPlan}</h3>
      {tomorrowPlan.length === 0 ? (
        <p>{strings.today.tomorrowPlanEmpty}</p>
      ) : (
        <ul data-slot="tomorrow-plan">
          {tomorrowPlan.map((item, index) => (
            <li key={index}>
              {item.label}：{item.detail}
            </li>
          ))}
        </ul>
      )}
      {resume ? (
        <div data-slot="resume">
          <p>
            {strings.today.resumeTitle}：{resume.course.title}
          </p>
          <p>
            {strings.today.nextSession}
            {resume.nextSession ?? strings.today.nextSessionUnset}
          </p>
          <button type="button" disabled={!agentReady} onClick={onResume}>
            {agentReady
              ? startedToday[resume.course.slug]
                ? strings.today.backToCourse
                : strings.today.resume
              : strings.today.preparing}
          </button>
        </div>
      ) : (
        <p>{strings.today.resumeEmpty}</p>
      )}
    </section>
  );
}

export function ReadingPanel({ shelf, shelfOverview, onShelfCards }: ReadingPanelProps) {
  return (
    <section data-slot="reading" aria-label={strings.tools.reading}>
      {shelf.status === "loading" && <p>{strings.today.loading}</p>}
      {shelf.status === "error" && <p role="alert">{shelf.message}</p>}
      {shelfOverview !== undefined && (
        <div data-slot="shelf-overview">
          {shelfOverview.tabs.map((tab) => (
            <button
              key={tab.slug}
              type="button"
              aria-pressed={tab.slug === shelfOverview.selected}
              onClick={() => shelfOverview.onSelect(tab.slug)}
            >
              {tab.label}
            </button>
          ))}
          {shelfOverview.view.status === "ready" && shelfOverview.view.value !== null && (
            <>
              <p>{shelfOverview.view.value.meta}</p>
              <ul>
                {shelfOverview.view.value.rows.map((row) => (
                  <li key={row.key}>
                    {row.title} · {row.pages} · {row.self.text}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {shelf.status === "ready" && (
        <div data-slot="reading-shelf">
          {[shelf.value.planned, shelf.value.free].map(
            (book) =>
              book !== null && (
                <div key={book.slug}>
                  <p>
                    {book.title} · {book.meta}
                  </p>
                  {book.next !== null && <p>{book.next}</p>}
                  {book.extracts.length > 0 && (
                    <ul>
                      {book.extracts.map((extract, index) => (
                        <li key={index}>
                          p.{extract.page} {extract.text} ·{" "}
                          {extract.carded === null
                            ? strings.reading.shelfPending
                            : strings.reading.shelfCarded(extract.carded)}
                        </li>
                      ))}
                    </ul>
                  )}
                  {book.pending > 0 && (
                    <button type="button" onClick={() => onShelfCards(book.slug)}>
                      {strings.reading.shelfCards(book.pending)}
                    </button>
                  )}
                </div>
              ),
          )}
          {shelf.value.queue.map((book) => (
            <p key={book.slug}>
              {book.title} · {strings.reading.shelfQueued(book.total, book.after, book.end)}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
