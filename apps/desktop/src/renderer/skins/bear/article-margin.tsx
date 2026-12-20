import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type RefObject,
} from "react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleLayout, ArticleNote } from "../../core/lesson-article/layout.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { ParagraphAsk } from "../../core/lesson-article/use-lesson-asks.js";
import { useMotion } from "../../core/motion/index.js";
import { Markdown } from "./content.js";
import { bearMotion } from "./motion.js";

const ENTER_TRANSITION: Transition = { type: "tween", duration: 0.22, ease: [0.2, 0.8, 0.2, 1] };
const EXIT_TRANSITION: Transition = { type: "tween", duration: 0.22, ease: [0.4, 0, 1, 1] };

interface MarginMetrics {
  measured: boolean;
  tops: Record<number, number>;
  heights: Record<string, number>;
}

interface ParagraphEntry {
  paragraph: number;
  notes: ParagraphAsk[];
}

interface PlacedParagraph extends ParagraphEntry {
  top: number;
}

interface PlacedNote {
  note: ArticleNote;
  key: string;
  top: number;
}

function sameMetrics(a: MarginMetrics, b: MarginMetrics): boolean {
  return (
    a.measured === b.measured &&
    JSON.stringify(a.tops) === JSON.stringify(b.tops) &&
    JSON.stringify(a.heights) === JSON.stringify(b.heights)
  );
}

function placeCards(
  paragraphs: ParagraphEntry[],
  notes: ArticleNote[],
  metrics: MarginMetrics,
): { paragraphs: PlacedParagraph[]; notes: PlacedNote[] } {
  if (!metrics.measured) {
    return {
      paragraphs: paragraphs.map((entry) => ({ ...entry, top: 0 })),
      notes: notes.map((note) => ({ note, key: `n-${note.key}`, top: 0 })),
    };
  }
  const placedParagraphs: PlacedParagraph[] = [];
  let bottom: number | null = null;
  for (const entry of paragraphs) {
    const base: number = metrics.tops[entry.paragraph] ?? 0;
    const top: number = bottom !== null && base < bottom + 12 ? bottom + 12 : base;
    bottom = top + (metrics.heights[`p-${entry.paragraph}`] ?? 0);
    placedParagraphs.push({ ...entry, top });
  }
  const placedNotes: PlacedNote[] = [];
  for (const note of notes) {
    const key = `n-${note.key}`;
    const top = bottom === null ? 0 : bottom + 12;
    bottom = top + (metrics.heights[key] ?? 0);
    placedNotes.push({ note, key, top });
  }
  return { paragraphs: placedParagraphs, notes: placedNotes };
}

interface ParagraphAskCardProps {
  article: ArticleState;
  current: ArticleCard;
  paragraph: number;
  notes: ParagraphAsk[];
  paraKey: string;
  top: number;
  enterTransition: Transition;
  exitTransition: Transition;
  register: (key: string, element: HTMLElement | null) => void;
  onCollapse: (paragraph: number) => void;
}

function ParagraphAskCard({
  article,
  current,
  paragraph,
  notes,
  paraKey,
  top,
  enterTransition,
  exitTransition,
  register,
  onCollapse,
}: ParagraphAskCardProps): JSX.Element {
  const [draft, setDraft] = useState("");
  const busy = article.asks.busy(current, paragraph);
  const send = (): void => {
    const question = draft.trim();
    if (question === "" || busy) return;
    setDraft("");
    article.asks.ask(current, paragraph, question);
  };
  const setRef = useCallback(
    (element: HTMLElement | null): void => register(paraKey, element),
    [paraKey, register],
  );
  return (
    <motion.section className="bear-article-ask" data-para={paragraph} style={{ top }} ref={setRef}
      initial={{ x: 16, opacity: 0 }} animate={{ x: 0, opacity: 1, transition: enterTransition }}
      exit={{ x: 16, opacity: 0, transition: exitTransition }}>
      <header>
        <span>{articleStrings.paragraphLabel(paragraph + 1)}</span>
        <button type="button" className="bear-link" onClick={() => onCollapse(paragraph)}>
          {articleStrings.collapse}
        </button>
      </header>
      {notes.map((note, index) => (
        <div className="bear-article-ask-item" key={`${note.at}-${index}`}>
          <div className="q">{note.question}</div>
          <div className="a">
            {note.answer === null ? (
              <span className="bear-article-ask-wait">{articleStrings.answering}</span>
            ) : (
              <Markdown markdown={note.answer} />
            )}
            {note.error !== null && <p className="err">{articleStrings.askError(note.error)}</p>}
          </div>
        </div>
      ))}
      <textarea className="bear-article-ask-input" rows={2} disabled={busy} value={draft}
        placeholder={notes.length === 0 ? articleStrings.askPlaceholder : articleStrings.followPlaceholder}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            send();
          }
        }} />
      <div className="bear-article-ask-actions">
        <button type="button" className="bear-btn-primary" disabled={busy || draft.trim() === ""} onClick={send}>
          {articleStrings.askSend}
        </button>
      </div>
    </motion.section>
  );
}

interface NoteCardProps {
  note: ArticleNote;
  noteKey: string;
  top: number;
  register: (key: string, element: HTMLElement | null) => void;
}

function NoteCard({ note, noteKey, top, register }: NoteCardProps): JSX.Element {
  const ref = useRef<HTMLElement | null>(null);
  useMotion(bearMotion, "appear", ref, [note.key]);
  const setRef = useCallback(
    (element: HTMLElement | null): void => {
      ref.current = element;
      register(noteKey, element);
    },
    [noteKey, register],
  );
  return (
    <section ref={setRef} className="bear-article-note" data-streaming={note.streaming ? "" : undefined} style={{ top }}>
      <div className="bear-article-note-q">
        <Markdown markdown={note.question} />
      </div>
      <div className="bear-article-note-a">
        {note.answer === "" ? (
          <span className="bear-article-note-wait">{articleStrings.answering}</span>
        ) : (
          <Markdown markdown={note.answer} />
        )}
      </div>
    </section>
  );
}

interface ArticleMarginProps {
  article: ArticleState;
  layout: ArticleLayout;
  current: ArticleCard;
  layoutRef: RefObject<HTMLDivElement | null>;
  collapsed: ReadonlySet<number>;
  opened: ReadonlySet<number>;
  onCollapse: (paragraph: number) => void;
  onExpand: (paragraph: number) => void;
}

export function ArticleMargin({
  article,
  layout,
  current,
  layoutRef,
  collapsed,
  opened,
  onCollapse,
  onExpand,
}: ArticleMarginProps): JSX.Element {
  const reduceMotion = useReducedMotion();
  const enterTransition: Transition = reduceMotion ? { duration: 0 } : ENTER_TRANSITION;
  const exitTransition: Transition = reduceMotion ? { duration: 0 } : EXIT_TRANSITION;
  const paragraphNotes = useMemo(() => article.asks.notesOf(current), [article.asks, current]);
  const cardNotes = useMemo(
    () => layout.notes.filter((note) => note.cardN === current.card.n),
    [current.card.n, layout.notes],
  );
  const paragraphCards = current.card.paragraphs
    .map((_, paragraph) => ({
      paragraph,
      notes: paragraphNotes.filter((note) => note.paragraph === paragraph),
    }))
    .filter((entry) => !collapsed.has(entry.paragraph) && (entry.notes.length > 0 || opened.has(entry.paragraph)));
  const cardEls = useRef(new Map<string, HTMLElement>());
  const previousCounts = useRef<{ cardId: string | null; counts: Map<number, number> }>({
    cardId: null,
    counts: new Map(),
  });
  const [metrics, setMetrics] = useState<MarginMetrics>({ measured: false, tops: {}, heights: {} });
  const register = useCallback((key: string, element: HTMLElement | null): void => {
    if (element === null) cardEls.current.delete(key);
    else cardEls.current.set(key, element);
  }, []);
  const notesSignature = paragraphNotes
    .map((note) => `${note.paragraph}:${note.question}:${note.answer ?? ""}:${note.error ?? ""}:${note.at}`)
    .join("|");
  const visibleKey = paragraphCards.map((entry) => entry.paragraph).join(",");
  const noteKey = cardNotes.map((note) => note.key).join("|");
  const layoutKey = `${current.toolCallId}#${notesSignature}#${visibleKey}#${noteKey}`;

  useLayoutEffect(() => {
    const layoutElement = layoutRef.current;
    if (layoutElement === null) return;
    const measure = (): void => {
      const layoutRect = layoutElement.getBoundingClientRect();
      const tops: Record<number, number> = {};
      let measured = layoutRect.height > 0;
      for (const element of layoutElement.querySelectorAll<HTMLElement>(".bear-article-p[data-para]")) {
        const paragraph = Number(element.dataset.para);
        if (!Number.isFinite(paragraph)) continue;
        const rect = element.getBoundingClientRect();
        if (rect.height > 0) measured = true;
        tops[paragraph] = rect.height > 0 ? rect.top - layoutRect.top : 0;
      }
      const heights: Record<string, number> = {};
      for (const [key, element] of cardEls.current) {
        const rect = element.getBoundingClientRect();
        if (rect.height > 0) measured = true;
        heights[key] = rect.height;
      }
      const next: MarginMetrics = { measured, tops, heights };
      setMetrics((previous) => (sameMetrics(previous, next) ? previous : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of layoutElement.querySelectorAll(".bear-article-p")) observer.observe(element);
    for (const element of cardEls.current.values()) observer.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [layoutKey, layoutRef]);

  useEffect(() => {
    const counts = new Map<number, number>();
    for (const note of paragraphNotes) {
      counts.set(note.paragraph, (counts.get(note.paragraph) ?? 0) + 1);
    }
    const previous = previousCounts.current;
    if (previous.cardId !== current.toolCallId) {
      previousCounts.current = { cardId: current.toolCallId, counts };
      return;
    }
    for (const [paragraph, count] of counts) {
      if (count > (previous.counts.get(paragraph) ?? 0)) onExpand(paragraph);
    }
    previousCounts.current = { cardId: current.toolCallId, counts };
  }, [current.toolCallId, onExpand, paragraphNotes]);

  const placed = placeCards(paragraphCards, cardNotes, metrics);

  return (
    <aside className="bear-article-margin" aria-label={articleStrings.margin}>
      <AnimatePresence initial={false}>
        {placed.paragraphs.map((entry) => (
          <ParagraphAskCard key={`p-${entry.paragraph}`} paraKey={`p-${entry.paragraph}`} article={article}
            current={current} paragraph={entry.paragraph} notes={entry.notes} top={entry.top}
            enterTransition={enterTransition} exitTransition={exitTransition} register={register} onCollapse={onCollapse} />
        ))}
      </AnimatePresence>
      {placed.notes.map(({ note, key, top }) => (
        <NoteCard key={key} noteKey={key} note={note} top={top} register={register} />
      ))}
    </aside>
  );
}
