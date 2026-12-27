import type { JSX, ReactNode, Ref } from "react";
import type { CanvasColor, CanvasNote, NoteShape } from "@shared/lesson-canvas.js";
import type { SectionTone } from "@shared/canvas-tone.js";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleNote } from "../../core/lesson-article/layout.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { NodeArticle } from "../../core/lesson-article/use-article.js";
import type { ParagraphAsk } from "../../core/lesson-article/use-lesson-asks.js";
import { cardNodeId } from "../../core/lesson-canvas/graph.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { ArticlePages, articleCardClick, useArticleMarks } from "./article-links.js";
import { AskThread, QuestionBody } from "./article-ask-thread.js";
import { DoubtBox, ReviewBadge } from "./article-review.js";
import { CanvasThink } from "./canvas-think.js";
import { Markdown } from "./content.js";
import { InlineText } from "./inline-text.js";

export function NodeFrame({
  id,
  kind,
  color,
  shape,
  selected,
  head,
  children,
  nodeRef,
  tone,
  title,
  open,
}: {
  id: string;
  kind: "card" | "ask" | "question" | "note" | "material" | "answer" | "concept";
  color: CanvasColor | null;
  shape?: NoteShape;
  selected: boolean;
  head: ReactNode;
  children: ReactNode;
  nodeRef?: Ref<HTMLElement>;
  tone?: SectionTone | undefined;
  title?: string | undefined;
  open?: boolean | undefined;
}): JSX.Element {
  return (
    <section
      className="bear-node"
      data-kind={kind}
      data-color={color ?? undefined}
      data-tone={tone}
      data-shape={shape}
      data-selected={selected ? "" : undefined}
      data-node={id}
      data-open={open === true ? "" : undefined}
      title={title}
      ref={nodeRef}
    >
      <header className="bear-node-head" data-drag="">
        {head}
      </header>
      {children}
    </section>
  );
}

export function CardNode({
  article,
  card,
  selected,
  onAsk,
  color = null,
}: {
  article: NodeArticle;
  card: ArticleCard;
  selected: boolean;
  onAsk?: (paragraph: number) => void;
  color?: CanvasColor | null;
}): JSX.Element {
  const content = card.card;
  const marks = useArticleMarks(content, content.check ?? null, undefined);
  const asks = article.asks.notesOf(card);
  return (
    <NodeFrame
      id={cardNodeId(content.n)}
      kind="card"
      color={color}
      selected={selected}
      head={
        <>
          <span className="bear-article-label">
            {articleStrings.cardLabel(content.n)}
            {content.section ? ` · ${content.section}` : ""}
          </span>
          {content.pages && <ArticlePages article={article} pages={content.pages} />}
          <ReviewBadge state={article.reviews.stateOf(card)} />
        </>
      }
    >
      <div className="bear-node-body" onClick={(event) => articleCardClick(article, event)}>
        <h3 className="bear-node-title">
          <InlineText text={content.title} />
        </h3>
        <DoubtBox article={article} card={card} />
        <div className="bear-node-paras">
          {content.paragraphs.map((paragraph, index) => {
            const count = asks.filter((ask) => ask.paragraph === index).length;
            return (
              <div
                className="bear-node-p"
                key={index}
                data-para={index}
                data-asked={count > 0 ? "" : undefined}
              >
                <Markdown
                  markdown={paragraph}
                  terms={marks?.sets[index] ?? null}
                  index={marks?.index ?? null}
                />
                <button
                  type="button"
                  className="bear-chip bear-chip--accent bear-node-p-ask"
                  onClick={(event) => {
                    event.stopPropagation();
                    onAsk?.(index);
                  }}
                >
                  {articleStrings.askHint}
                </button>
              </div>
            );
          })}
        </div>
        <CanvasThink article={article} card={card} />
      </div>
    </NodeFrame>
  );
}

export function AskNode({
  article,
  card,
  paragraph,
  notes,
  selected,
  onClose,
  color = null,
}: {
  article: NodeArticle;
  card: ArticleCard;
  paragraph: number;
  notes: ParagraphAsk[];
  selected: boolean;
  onClose: () => void;
  color?: CanvasColor | null;
}): JSX.Element {
  return (
    <NodeFrame
      id={`ask:${card.card.n}:${paragraph}`}
      kind="ask"
      color={color}
      selected={selected}
      head={
        <>
          <span className="bear-node-dot" aria-hidden="true" />
          <span>{canvasStrings.askHead(card.card.n, paragraph + 1)}</span>
          {notes.length === 0 && (
            <button
              type="button"
              className="bear-node-x"
              aria-label={canvasStrings.closeAsk}
              onClick={onClose}
            >
              ×
            </button>
          )}
        </>
      }
    >
      <AskThread article={article} card={card} paragraph={paragraph} notes={notes} />
    </NodeFrame>
  );
}

export function QuestionNode({
  note,
  cardN,
  selected,
  color = null,
}: {
  note: ArticleNote;
  cardN: number;
  selected: boolean;
  color?: CanvasColor | null;
}): JSX.Element {
  return (
    <NodeFrame
      id={`q:${note.key}`}
      kind="question"
      color={color}
      selected={selected}
      head={
        <>
          <span className="bear-node-dot" aria-hidden="true" />
          <span>{canvasStrings.questionHead(cardN)}</span>
        </>
      }
    >
      <QuestionBody note={note} />
    </NodeFrame>
  );
}

export function NoteNode({
  note,
  selected,
  onText,
  onRemove,
  color = null,
  label,
  far = false,
  viewOnly = false,
}: {
  note: CanvasNote;
  selected: boolean;
  onText: (text: string) => void;
  onRemove: () => void;
  color?: CanvasColor | null;
  label?: string;
  far?: boolean;
  viewOnly?: boolean | undefined;
}): JSX.Element {
  const removeButton = viewOnly ? null : (
    <button
      type="button"
      className="bear-node-x"
      aria-label={canvasStrings.remove}
      onClick={onRemove}
    >
      ×
    </button>
  );
  return (
    <NodeFrame
      id={note.id}
      kind="note"
      color={color}
      shape={note.shape}
      selected={selected}
      title={far ? canvasStrings.zoomCardTitle : undefined}
      head={
        note.shape === "pill" ? (
          removeButton
        ) : (
          <>
            <span className="bear-node-dot" aria-hidden="true" />
            <span>{label ?? (note.parent !== null ? canvasStrings.note : canvasStrings.node)}</span>
            {removeButton}
          </>
        )
      }
    >
      {note.quote !== null && note.quote !== "" && (
        <blockquote className="bear-node-quote">{note.quote}</blockquote>
      )}
      {far && (
        <div className="bear-note-far">
          <span className="bear-note-far-text">{note.text}</span>
        </div>
      )}
      <textarea
        className="bear-node-text"
        placeholder={canvasStrings.notePlaceholder}
        rows={1}
        wrap={note.shape === "pill" ? "off" : undefined}
        value={note.text}
        readOnly={viewOnly}
        onChange={(event) => onText(event.target.value)}
        onInput={(event) => {
          event.currentTarget.style.height = `${event.currentTarget.scrollHeight}px`;
        }}
      />
    </NodeFrame>
  );
}
