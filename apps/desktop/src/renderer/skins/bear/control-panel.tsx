/**
 * Bear 总控面板 (design `?d=dash`, PANEL-PLAN): one page for the 总控 session.
 *
 * Top: one status line. Then 今天, 本周 / 本月, 领域 in one column (control-v3 ①, 术语 merged
 * into 领域 12-01); below:
 * 总进度, 书房, 卡片 in three columns. 今天右边放得下时并排「开课前回想一下」（recall.html）。Every
 * block has its own loading state (checklist 1.3); copy comes from
 * `strings.panel` and `strings.planbook`, styles only use Bear tokens.
 */

import { Fragment, useContext, useEffect, useMemo, useRef } from "react";
import type { ControlPanelProps } from "../contract.js";
import type { PanelTile } from "../../core/board/panel.js";
import { strings } from "../../core/strings.js";
import { PlanbookBody } from "./planbook.js";
import { ChangesBanner } from "./changes-banner.js";
import { NextCycleBanner, NextCycleWizard } from "./next-cycle.js";
import { DomainStrip } from "./domain-strip.js";
import { Block, Cards, Progress, WeekControls } from "./control-panel-blocks.js";
import { StudiedRow } from "./studied-row.js";
import { RecallBlock } from "./recall-block.js";
import { RoutinePage } from "./routine-page.js";
import { routineStrings } from "../../core/board/routine-strings.js";
import { ShelfTabs } from "./control-shelf-tabs.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { NavSectionContext, showBlock } from "./nav-section.js";
import { DomainsSinkContext, TilesSinkContext } from "./tiles-context.js";
import { CreateSubjectContext } from "../../core/nav/use-create-subject.js";
import { StartSubjectCard } from "./start-subject-card.js";

/**
 * 总控 v3 ①: the six tiles are one status line, each a button that jumps to its
 * block, separated by 「·」 and closed by the two right-hand links. 周期 reads as
 * value + sub; the rest read as label + value (plus a suffix such as 到期) and
 * keep the sub as the hover title, so the line stays short.
 */
export function StatusStrip({
  tiles,
  onJump,
  onAskBrief,
  busy,
}: {
  tiles: PanelTile[];
  onJump(key: PanelTile["key"]): void;
  onOpenSkills(): void;
  onAskBrief(): void;
  busy: boolean;
}) {
  return (
    <nav className="bear-cp-strip">
      {tiles.map((tile, index) => (
        <Fragment key={tile.key}>
          {index > 0 && (
            <span className="bear-cp-sep" aria-hidden="true">
              ·
            </span>
          )}
          <button
            type="button"
            className={`bear-chip bear-cp-chip${tile.value === "" ? " is-loading" : ""}${tile.warn ? " is-warn" : ""}`}
            title={tile.sub !== "" ? tile.sub : undefined}
            onClick={() => onJump(tile.key)}
          >
            {tile.key === "cycle" ? (
              <>
                <b>{tile.value}</b>
                {tile.sub !== "" && ` ${tile.sub}`}
              </>
            ) : (
              <>
                {strings.panel.tileLabels[tile.key]} <b>{tile.value}</b>
                {strings.panel.tileSuffix[tile.key]}
              </>
            )}
          </button>
        </Fragment>
      ))}
      <span className="bear-cp-strip-acts">
        <button type="button" className="bear-link" disabled={busy} onClick={onAskBrief}>
          {strings.panel.askToday}
        </button>
      </span>
    </nav>
  );
}

const BLOCK_IDS: Partial<Record<PanelTile["key"], string>> = {
  cycle: "bear-cp-progress",
  today: "bear-cp-today",
  week: "bear-cp-week",
  shelf: "bear-cp-shelf",
  cards: "bear-cp-cards",
};

export function ControlPanel(props: ControlPanelProps) {
  const section = useContext(NavSectionContext);
  const createSubject = useContext(CreateSubjectContext);
  const noSubjects = props.domains !== undefined && props.domains !== null && props.domains.length === 0;
  const sink = useContext(TilesSinkContext);
  useEffect(() => {
    sink?.(props.tiles);
  }, [sink, props.tiles]);
  const domainsSink = useContext(DomainsSinkContext);
  const onOpenDomain = useRef(props.onOpenDomain);
  useEffect(() => {
    onOpenDomain.current = props.onOpenDomain;
  }, [props.onOpenDomain]);
  const domains = props.domains;
  // The panel rebuilds `props.domains` every render; emit only when its content
  // actually changes, or setting the sink would loop forever.
  const domainSignature =
    domains === undefined || domains === null
      ? null
      : domains.map((domain) => `${domain.id}\u0001${domain.title}\u0001${(domain.courses ?? []).join(",")}`).join("\u0002");
  const bookSubjects = useMemo(() => {
    const map: Record<string, string | null> = {};
    for (const row of props.shelf ?? []) {
      if (row.kind === "book") map[row.slug] = row.subject;
    }
    for (const row of props.shelfCourse ?? []) map[row.slug] = row.subject;
    return map;
  }, [props.shelf, props.shelfCourse]);
  const bookSignature = Object.entries(bookSubjects)
    .map(([slug, subject]) => `${slug}\u0001${subject ?? ""}`)
    .join("\u0002");
  const sinkSignature = `${domainSignature ?? ""}\u0003${bookSignature}`;
  const sentDomainSignature = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (domainsSink === null || domains === undefined || domains === null || props.onOpenDomain === undefined) return;
    if (sentDomainSignature.current === sinkSignature) return;
    sentDomainSignature.current = sinkSignature;
    const list = domains.map((domain) => ({ id: domain.id, title: domain.title, courses: domain.courses ?? [] }));
    domainsSink({
      domains: list,
      bookSubjects,
      open: (id, question) => onOpenDomain.current?.(id, list.find((domain) => domain.id === id)?.title ?? "", question),
    });
  }, [domainsSink, domains, sinkSignature, bookSubjects, props.onOpenDomain]);
  const readingCount =
    props.shelf === null ? null : props.shelf.filter((row) => row.kind === "book" && row.status === "reading").length;
  const shelfCaption =
    readingCount === null ? undefined : shelfReadingStrings.caption(readingCount, props.papers?.inbox.length ?? 0);
  const weekRef = useRef<HTMLDivElement | null>(null);
  const weekFocus = props.weekFocus ?? 0;
  useEffect(() => {
    if (weekFocus === 0) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    weekRef.current?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  }, [weekFocus]);
  // 每日必做 has no block on this page (its own page is a later batch): the
  // tile click does nothing until that page takes over.
  const jump = (key: PanelTile["key"]): void => {
    const id = BLOCK_IDS[key];
    if (id === undefined) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(id)?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  };
  return (
    <div className="bear-cp" data-section={section !== "all" ? section : undefined}>
      {showBlock(section, "strip") && (
        <StatusStrip
          tiles={props.tiles}
          onJump={jump}
          onOpenSkills={props.onOpenSkills}
          onAskBrief={props.onAskBrief}
          busy={props.busy}
        />
      )}
      {showBlock(section, "routine") && (
        <Block id="bear-cp-routine" title={routineStrings.pageTitle} caption={routineStrings.pageSub}>
          <RoutinePage routine={props.routine ?? null} onEdit={props.onRoutineEdit} />
        </Block>
      )}
      {showBlock(section, "today") && (
        <Block
        id="bear-cp-today"
        title={strings.panel.blockToday}
        caption={
          props.day === null
            ? undefined
            : strings.planbook.dayCaption(props.day.date, props.day.weekday, props.day.type)
        }
        actions={
          <>
            {!props.shownToday && (
              <button type="button" className="bear-link bear-link--md" onClick={props.onBackToToday}>
                {strings.panel.backToToday}
              </button>
            )}
            {section === "today" && (
              <button
                type="button"
                className="bear-link bear-link--md"
                disabled={props.busy}
                onClick={props.onAskBrief}
              >
                {strings.panel.askToday}
              </button>
            )}
            <button type="button" className="bear-link bear-link--md" onClick={props.onPrint}>
              {strings.panel.todayPrint}
            </button>
          </>
        }
      >
        {props.day === null ? (
          <p className="bear-cp-meta">{strings.panel.blockLoading}</p>
        ) : (
          <div className="bear-cp-todayrow">
            <div className="bear-cp-todaymain">
              <PlanbookBody
                view="day"
                day={props.day}
                week={null}
                month={null}
                todayCard={
                  noSubjects && props.shownToday ? (
                    <>
                      <StartSubjectCard createSubject={createSubject} />
                      {props.todayCard !== null && (
                        <>
                          {props.todayCard}
                          <StudiedRow entries={props.studied} />
                        </>
                      )}
                    </>
                  ) : props.todayCard !== null ? (
                    <>
                      {props.todayCard}
                      <StudiedRow entries={props.studied} />
                    </>
                  ) : null
                }
                tomorrow={props.tomorrow}
                dayNote={props.dayNote}
                onOpenDay={props.onOpenDay}
                onOpenAnki={props.onOpenAnki}
              />
            </div>
            {props.shownToday && props.recall !== undefined && (
              <RecallBlock
                groups={props.recall}
                onOpenTerm={props.onOpenTerm}
                onOpenDomain={props.onOpenDomain}
              />
            )}
          </div>
        )}
      </Block>
      )}
      {showBlock(section, "week") && (
        <div ref={weekRef}>
        <Block
          id="bear-cp-week"
          title={props.view === "month" ? strings.panel.blockMonth : strings.panel.blockWeek}
        >
          <WeekControls {...props} />
          {props.nextCycle !== undefined && <NextCycleBanner view={props.nextCycle} />}
          {props.changes !== null && <ChangesBanner changes={props.changes} />}
          <PlanbookBody
            view={props.view === "month" ? "month" : "week"}
            day={null}
            week={props.week}
            month={props.month}
            todayCard={null}
            tomorrow={null}
            dayNote={props.dayNote}
            onOpenDay={props.onOpenDay}
            onOpenAnki={props.onOpenAnki}
            marks={props.changes?.marks ?? null}
          />
        </Block>
      </div>
      )}
      {showBlock(section, "domain") && props.domains !== undefined && props.onOpenDomain && (
        <DomainStrip domains={props.domains} onOpen={props.onOpenDomain} />
      )}
      <div className="bear-cp-row3">
        {showBlock(section, "progress") && (
          <Block
            id="bear-cp-progress"
            title={strings.panel.blockProgress}
            caption={strings.panel.blockProgressCaption}
          >
            <Progress overview={props.overview} courseStop={props.courseStop} />
          </Block>
        )}
        {showBlock(section, "shelf") && (
          <Block
            id="bear-cp-shelf"
            title={strings.panel.blockShelf}
            caption={shelfCaption}
            actions={
              section !== "shelf" ? (
                <button type="button" className="bear-link bear-link--md" onClick={() => props.onOpenShelf()}>
                  {strings.panel.shelfOpen}
                </button>
              ) : undefined
            }
          >
            <ShelfTabs {...props} />
          </Block>
        )}
        {showBlock(section, "cards") && (
          <Block
            id="bear-cp-cards"
            title={strings.panel.blockCards}
            actions={
              <button type="button" className="bear-link bear-link--md" onClick={props.onOpenCards}>
                {strings.panel.cardsNew}
              </button>
            }
          >
            <Cards stats={props.cards} />
          </Block>
        )}
      </div>
      {props.nextCycle !== undefined && <NextCycleWizard view={props.nextCycle} />}
    </div>
  );
}
