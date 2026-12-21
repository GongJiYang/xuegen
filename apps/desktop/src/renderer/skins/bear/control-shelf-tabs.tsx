// Bear 总控 「书房」 的两个 tab：书 / 论文（reading-redesign-1203 ①）。

import { useContext, useState } from "react";
import type { ControlPanelProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { ShelfWeekStrip } from "./shelf-week.js";
import { AddBook, ShelfList } from "./control-shelf.js";
import { ShelfPapers } from "./control-papers.js";
import { ShellNavContext } from "./tiles-context.js";

type ShelfTab = "books" | "papers";

export function ShelfTabs(props: ControlPanelProps) {
  const [tab, setTab] = useState<ShelfTab>("books");
  const nav = useContext(ShellNavContext);
  const s = shelfReadingStrings;
  const inbox = props.papers?.inbox.length ?? 0;
  return (
    <>
      <div
        className="bear-tabs bear-cp-tabs"
        role="tablist"
        aria-label={strings.panel.blockShelf}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            setTab((now) => (now === "books" ? "papers" : "books"));
          }
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "books"}
          tabIndex={tab === "books" ? 0 : -1}
          className={`bear-tab bear-cp-tab${tab === "books" ? " is-on" : ""}`}
          onClick={() => setTab("books")}
        >
          {s.tabBooks}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "papers"}
          tabIndex={tab === "papers" ? 0 : -1}
          className={`bear-tab bear-cp-tab${tab === "papers" ? " is-on" : ""}`}
          onClick={() => setTab("papers")}
        >
          {s.tabPapers(inbox)}
        </button>
      </div>
      {tab === "books" ? (
        <>
          {props.shelfWeek != null && <ShelfWeekStrip view={props.shelfWeek} />}
          {props.shelfWeek != null && <p className="bear-cp-meta bear-cp-weeknote">{s.weekNote}</p>}
          <p className="bear-cp-meta bear-shelf-askline">
            {s.askControl}
            {nav !== null && (
              <>
                {" · "}
                <button type="button" className="bear-cp-link" onClick={() => nav.openChat()}>
                  {s.askControlLink}
                </button>
              </>
            )}
          </p>
          <ShelfList
            rows={props.shelf}
            shelfCourse={props.shelfCourse}
            unplanned={props.unplanned}
            subjects={props.domains ?? null}
            onAsk={props.onAsk}
            onSetMode={props.onSetMode}
            onSetCards={props.onSetCards}
            onViewDigest={props.onViewDigest}
          />
          <p className="bear-cp-foot">
            <AddBook onAsk={props.onAsk} />
          </p>
        </>
      ) : (
        <ShelfPapers
          papers={props.papers}
          onAsk={props.onAsk}
          onPaperPriority={props.onPaperPriority}
          onPaperDrop={props.onPaperDrop}
          onViewPaper={props.onViewPaper}
        />
      )}
    </>
  );
}
