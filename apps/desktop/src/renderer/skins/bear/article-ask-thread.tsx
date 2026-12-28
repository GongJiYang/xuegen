import { useState, type JSX } from "react";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleNote } from "../../core/lesson-article/layout.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { NodeArticle } from "../../core/lesson-article/use-article.js";
import type { ParagraphAsk } from "../../core/lesson-article/use-lesson-asks.js";
import { Markdown } from "./content.js";
import { useAskDisabled } from "../../core/lesson-canvas/ask-availability.js";

export function AskThread({
  article,
  card,
  paragraph,
  notes,
}: {
  article: NodeArticle;
  card: ArticleCard;
  paragraph: number;
  notes: ParagraphAsk[];
}): JSX.Element {
  const [draft, setDraft] = useState("");
  const disabled = useAskDisabled();
  const busy = article.asks.busy(card, paragraph);
  const send = (): void => {
    const question = draft.trim();
    if (question === "" || busy || disabled) return;
    setDraft("");
    article.asks.ask(card, paragraph, question);
  };
  return (
    <>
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
      <textarea
        className="bear-textarea bear-textarea--body bear-article-ask-input"
        rows={2}
        disabled={busy}
        value={draft}
        placeholder={notes.length === 0 ? articleStrings.askPlaceholder : articleStrings.followPlaceholder}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            send();
          }
        }}
      />
      <div className="bear-article-ask-actions">
        <button type="button" className="bear-btn bear-btn-primary" disabled={busy || disabled || draft.trim() === ""} onClick={send}>
          {articleStrings.askSend}
        </button>
      </div>
    </>
  );
}

export function QuestionBody({ note }: { note: ArticleNote }): JSX.Element {
  return (
    <>
      <div className="bear-article-note-q">
        <Markdown markdown={note.question} />
      </div>
      <div className="bear-article-note-a">
        {note.answer === "" ? (
          <span className="bear-article-note-wait">
            {note.streaming ? articleStrings.answering : articleStrings.notAnswered}
          </span>
        ) : (
          <Markdown markdown={note.answer} />
        )}
      </div>
    </>
  );
}
