import { useRef, useState, type JSX } from "react";
import type { ArticleLayout, ArticleNote } from "../../core/lesson-article/layout.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { useMotion } from "../../core/motion/index.js";
import type { ThreadProps } from "../contract.js";
import { ArticleBlock } from "./article-block.js";
import { ArticleToc } from "./article-toc.js";
import { ArticleTop } from "./article-top.js";
import { Markdown } from "./content.js";
import { bearMotion } from "./motion.js";

function ArticleNoteCard({ note }: { note: ArticleNote }): JSX.Element {
  const ref = useRef<HTMLElement | null>(null);
  useMotion(bearMotion, "appear", ref, [note.key]);
  return (
    <section ref={ref} className="bear-article-note" data-streaming={note.streaming ? "" : undefined}>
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

export function ArticleColumn({
  article,
  layout,
  renderMessage,
}: {
  article: ArticleState;
  layout: ArticleLayout;
  renderMessage: ThreadProps["renderMessage"];
}): JSX.Element | null {
  const [tocOpen, setTocOpen] = useState(false);
  const view = article.view;
  const current = view?.current ?? null;
  if (view === null || current === null) return null;
  const notes = layout.notes.filter((note) => note.cardN === current.card.n);
  return (
    <div className="bear-article-layout">
      <div className="bear-article-main">
        <ArticleTop article={article} onToc={() => setTocOpen(true)} />
        <ArticleBlock article={article} />
        {layout.failure !== null && (
          <div className="bear-article-failure">{renderMessage(layout.failure, false)}</div>
        )}
        <ArticleToc
          open={tocOpen}
          onClose={() => setTocOpen(false)}
          article={article}
          layout={layout}
        />
      </div>
      <aside className="bear-article-margin" aria-label={articleStrings.margin}>
        {notes.map((note) => (
          <ArticleNoteCard key={note.key} note={note} />
        ))}
      </aside>
    </div>
  );
}
