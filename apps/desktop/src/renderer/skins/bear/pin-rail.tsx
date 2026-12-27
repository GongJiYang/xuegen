/**
 * Bear pin rail (design `?d=pin`): the lesson's 今日要点 and the latest round of
 * questions, pinned in the blank margin right of the column (task #206). When
 * the margin is too narrow (drawer open, small window) or the user collapsed it,
 * it folds into a chip that opens the same content as a popover. Jump links
 * scroll the transcript back to the source message.
 */

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { PinBoard } from "../../core/chat/pin-board.js";
import { strings } from "../../core/strings.js";
import { navStrings } from "../../core/nav/strings.js";
import { markdownToHast } from "../../core/content/markdown-to-hast.js";
import { typesetHast } from "../../core/content/typeset.js";
import { hastToReact } from "../../core/content/hast-react.js";
import { InlineText } from "./inline-text.js";

/** Inline Markdown with KaTeX, through the same pipeline as the transcript. */
function Inline({ text }: { text: string }) {
  const tree = useMemo(
    () => typesetHast(markdownToHast(text), { glue: "bear-glue", number: "bear-num" }),
    [text],
  );
  return <span className="bear-pin-md">{hastToReact(tree)}</span>;
}

/** Rail width plus a gap, in px: the right margin must be at least this wide. */
const NEEDED = 300;

export const PIN_HIDDEN_KEY = "xuegen.pin.hidden";

export function readHidden(): boolean {
  try {
    return window.localStorage.getItem(PIN_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeHidden(hidden: boolean): void {
  try {
    window.localStorage.setItem(PIN_HIDDEN_KEY, hidden ? "1" : "0");
  } catch {
    // Storage can be unavailable (private mode); the toggle still works in memory.
  }
}

export function jumpTo(pane: RefObject<HTMLElement | null>, messageId: string): void {
  const target = pane.current?.querySelector(`[data-message-id="${CSS.escape(messageId)}"]`);
  target?.scrollIntoView({ block: "start", behavior: "smooth" });
}

/** The 今日要点 list; `showJump` is off when the caller draws its own footer. */
export function PinDefs({
  defs,
  pane,
  showJump = true,
  onJump,
}: {
  defs: NonNullable<PinBoard["defs"]>;
  pane: RefObject<HTMLElement | null>;
  showJump?: boolean;
  onJump?: (() => void) | undefined;
}): React.ReactNode {
  return (
    <>
      <ol className="bear-pin-defs">
        {defs.items.map((item, index) => (
          <li key={index}>
            {item.term && (
              <b>
                <InlineText text={item.term} />
              </b>
            )}
            <span>
              <Inline text={item.body} />
            </span>
          </li>
        ))}
      </ol>
      {showJump && (
        <button
          type="button"
          className="bear-link bear-link--soft bear-pin-jump"
          onClick={() => {
            jumpTo(pane, defs.messageId);
            onJump?.();
          }}
        >
          {strings.chat.pinJumpDefs}
        </button>
      )}
    </>
  );
}

function Sections({
  pin,
  pane,
  onJump,
}: {
  pin: PinBoard;
  pane: RefObject<HTMLElement | null>;
  onJump?: () => void;
}) {
  const [openDefs, setOpenDefs] = useState(true);
  const [openQuestions, setOpenQuestions] = useState(true);
  const defs = pin.defs;
  const questions = pin.questions;
  const jump = (id: string): void => {
    jumpTo(pane, id);
    onJump?.();
  };
  return (
    <>
      {defs && (
        <section className="bear-pin-section">
          <button
            type="button"
            className="bear-pin-head"
            aria-expanded={openDefs}
            onClick={() => setOpenDefs((v) => !v)}
          >
            <span>{defs.title || strings.chat.pinDefs}</span>
            <span className="bear-pin-toggle">{openDefs ? "▾" : "▸"}</span>
          </button>
          {openDefs && <PinDefs defs={defs} pane={pane} onJump={onJump} />}
        </section>
      )}
      {questions && (
        <section className="bear-pin-section">
          <button
            type="button"
            className="bear-pin-head"
            aria-expanded={openQuestions}
            onClick={() => setOpenQuestions((v) => !v)}
          >
            <span>{strings.chat.pinQuestions}</span>
            <span className="bear-pin-toggle">{openQuestions ? "▾" : "▸"}</span>
          </button>
          {openQuestions && (
            <>
              <ol className="bear-pin-qs">
                {questions.items.map((text, index) => (
                  <li key={index}>
                    <span className="bear-pin-n">{index + 1}</span>
                    <span>
                      <Inline text={text} />
                    </span>
                  </li>
                ))}
              </ol>
              <button type="button" className="bear-link bear-link--soft bear-pin-jump" onClick={() => jump(questions.messageId)}>
                {strings.chat.pinJumpQuestions}
              </button>
            </>
          )}
        </section>
      )}
    </>
  );
}

/** Whether the blank margin right of `anchor` (inside its `.bear-col`) fits the rail; follows window and drawer changes. */
function useWideMargin(anchor: RefObject<HTMLElement | null>): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const element = anchor.current;
    const column = element?.closest(".bear-col");
    if (!element || !column) return;
    const measure = (): void => {
      const right = column.getBoundingClientRect().right - element.getBoundingClientRect().right;
      setWide(right >= NEEDED);
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      measure();
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    return () => observer.disconnect();
  }, [anchor]);
  return wide;
}

export function PinRail({ pin, pane }: { pin: PinBoard; pane: RefObject<HTMLElement | null> }) {
  const anchor = useRef<HTMLDivElement | null>(null);
  const wide = useWideMargin(anchor);
  const [hidden, setHidden] = useState(readHidden);
  const [open, setOpen] = useState(false);
  const chip = strings.chat.pinChip(pin.defs?.items.length ?? 0, pin.questions?.items.length ?? 0);
  const updateHidden = (next: boolean): void => {
    setHidden(next);
    writeHidden(next);
  };
  return (
    <div ref={anchor} className="bear-pin-anchor">
      {wide && !hidden ? (
        <aside className="bear-pin-rail" aria-label={strings.chat.pinDefs}>
          <Sections pin={pin} pane={pane} />
          <button
            type="button"
            className="bear-link bear-pin-collapse"
            onClick={() => updateHidden(true)}
          >
            {navStrings.pinCollapse}
          </button>
        </aside>
      ) : (
        <div className="bear-pin-chipwrap">
          <button
            type="button"
            className="bear-chip bear-pin-chip"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {chip}
          </button>
          {open && (
            <div className="bear-pop bear-pin-pop">
              <Sections pin={pin} pane={pane} onJump={() => setOpen(false)} />
              {hidden && (
                <button
                  type="button"
                  className="bear-link bear-pin-expand"
                  onClick={() => updateHidden(false)}
                >
                  {navStrings.pinExpand}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
