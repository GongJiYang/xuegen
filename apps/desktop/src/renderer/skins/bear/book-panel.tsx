/**
 * The open book's right column (shelf-1206 ②, layout changed 12-07): segments
 * or chapters and sections on one tab, written digests on the other. It shares
 * the study panel's shell slot, outer frame and tab styles.
 */

import { useContext, useEffect, useRef, useState, type ReactElement, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { PinBoard } from "../../core/chat/pin-board.js";
import type { ChatMessage } from "@shared/protocol.js";
import type { AnswerPanelView } from "../../core/exercise/view.js";
import { exerciseStrings } from "../../core/exercise/strings.js";
import type { BookPanelView } from "../../core/shelf-book/book-view.js";
import { bookPanelStrings } from "../../core/shelf-book/panel-strings.js";
import { readHidden, writeHidden } from "./pin-rail.js";
import { StudyPanel } from "./study-panel.js";
import { StudySlotContext } from "./study-slot.js";
import { NavSectionContext } from "./nav-section.js";

type BookTab = "rows" | "digests";

function unitOf(view: BookPanelView): "段" | "节" {
  return view.groups.some((group) => group.title !== null) ? "节" : "段";
}

function DigestRow({
  digest,
  load,
}: {
  digest: BookPanelView["digests"][number];
  load: ((index: number) => Promise<string | null>) | undefined;
}): ReactElement {
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const open = (): void => {
    if (text !== null || loading || load === undefined) return;
    setLoading(true);
    void load(digest.index).then((result) => {
      setText(result);
      setLoading(false);
    });
  };
  return (
    <details className="bear-book-digest" onToggle={(event) => event.currentTarget.open && open()}>
      <summary>{digest.heading}</summary>
      {loading ? (
        <p className="bear-study-empty">{bookPanelStrings.digestLoading}</p>
      ) : text !== null ? (
        <div className="bear-book-digest-text">{text}</div>
      ) : null}
    </details>
  );
}

export function BookPanel({
  view,
  onAsk,
  onDigest,
  onHiddenChange,
}: {
  view: BookPanelView | "loading" | "failed";
  onAsk?: ((text: string) => void) | undefined;
  onDigest?: ((index: number) => Promise<string | null>) | undefined;
  onHiddenChange?: ((hidden: boolean) => void) | undefined;
}): ReactElement {
  const [hidden, setHidden] = useState(readHidden);
  const [tab, setTab] = useState<BookTab>("rows");
  const slot = useContext(StudySlotContext);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const scrolledFor = useRef<string | null>(null);
  const place = (node: ReactElement): ReactElement =>
    slot === null ? node : createPortal(node, slot);

  useEffect(() => {
    onHiddenChange?.(hidden);
  }, [hidden, onHiddenChange]);

  useEffect(() => {
    if (tab !== "rows" || typeof view === "string") return;
    const key = `${view.slug}:${tab}`;
    if (scrolledFor.current === key) return;
    scrolledFor.current = key;
    const today = bodyRef.current?.querySelector('[data-state="today"]');
    today?.scrollIntoView?.({ block: "nearest" });
  }, [tab, view]);

  if (hidden) {
    return place(
      <button
        type="button"
        className="bear-study-show"
        onClick={() => {
          setHidden(false);
          writeHidden(false);
        }}
      >
        {bookPanelStrings.tabRows("段")}
      </button>,
    );
  }

  const unit = typeof view === "string" ? "段" : unitOf(view);
  const label = typeof view === "string" ? bookPanelStrings.tabRows(unit) : view.short;
  const hide = (): void => {
    setHidden(true);
    writeHidden(true);
  };

  return place(
    <aside className="bear-study bear-book" aria-label={label}>
      {typeof view !== "string" && <p className="bear-book-head">{view.head}</p>}
      <div className="bear-tabs bear-study-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          className="bear-tab bear-study-tab"
          aria-selected={tab === "rows"}
          onClick={() => setTab("rows")}
        >
          {bookPanelStrings.tabRows(unit)}
        </button>
        <button
          type="button"
          role="tab"
          className="bear-tab bear-study-tab"
          aria-selected={tab === "digests"}
          onClick={() => setTab("digests")}
        >
          {bookPanelStrings.tabDigests(typeof view === "string" ? 0 : view.digests.length)}
        </button>
        <button type="button" className="bear-study-hide bear-btn bear-btn-icon" aria-label={exerciseStrings.studyHide} onClick={hide}>
          ⇥
        </button>
      </div>

      {typeof view === "string" ? (
        <div className="bear-study-body">
          <p className="bear-study-empty">
            {view === "loading" ? bookPanelStrings.loading : bookPanelStrings.failed}
          </p>
        </div>
      ) : tab === "rows" ? (
        <div className="bear-study-body" ref={bodyRef}>
          {view.groups.length === 0 ? (
            <p className="bear-study-empty">{bookPanelStrings.noRows}</p>
          ) : (
            view.groups.map((group, groupIndex) => (
              <section key={`${group.title ?? "rows"}-${groupIndex}`}>
                {group.title !== null && <p className="bear-book-group">{group.title}</p>}
                {group.rows.map((row) => (
                  <button
                    key={row.key}
                    type="button"
                    className="bear-book-row"
                    data-state={row.state}
                    onClick={() => onAsk?.(row.ask)}
                  >
                    <span className="bear-book-mark">{row.state === "read" ? "✓" : row.state === "today" ? "●" : ""}</span>
                    <span className="bear-book-label">{row.label}</span>
                    <span className="bear-book-title">{row.title}</span>
                    <span className="bear-book-pages">{row.pages}</span>
                    {row.digest ? <span className="bear-book-dot" title="写过要点" /> : <span />}
                  </button>
                ))}
              </section>
            ))
          )}
          <p className="bear-study-empty bear-book-legend">{bookPanelStrings.legend}</p>
        </div>
      ) : (
        <div className="bear-study-body">
          {view.digests.length === 0 ? (
            <p className="bear-study-empty">{bookPanelStrings.noDigests}</p>
          ) : (
            view.digests.map((digest) => <DigestRow key={digest.index} digest={digest} load={onDigest} />)
          )}
        </div>
      )}
    </aside>,
  );
}

/** The right column of a book session: the book panel, or the study panel otherwise. */
export function SideStudy({
  book,
  onBookAsk,
  onBookDigest,
  pin,
  messages,
  answerPanel,
  onOpenAnswers,
  onHiddenChange,
  pane,
}: {
  book?: BookPanelView | null | "loading" | "failed" | undefined;
  onBookAsk?: ((text: string) => void) | undefined;
  onBookDigest?: ((index: number) => Promise<string | null>) | undefined;
  pin: PinBoard | null;
  messages: ChatMessage[];
  answerPanel: AnswerPanelView | null;
  onOpenAnswers?: ((messageId: string, index: number) => void) | undefined;
  onHiddenChange?: ((hidden: boolean) => void) | undefined;
  pane: RefObject<HTMLElement | null>;
}): ReactElement {
  const section = useContext(NavSectionContext);
  if (section !== "all" && section !== "today") return <></>;
  if (book != null) {
    return <BookPanel view={book} onAsk={onBookAsk} onDigest={onBookDigest} onHiddenChange={onHiddenChange} />;
  }
  return (
    <StudyPanel
      pin={pin}
      messages={messages}
      answerPanel={answerPanel}
      onOpenAnswers={onOpenAnswers}
      onHiddenChange={onHiddenChange}
      pane={pane}
    />
  );
}
