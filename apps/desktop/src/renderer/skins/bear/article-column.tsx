import { useCallback, useLayoutEffect, useRef, useState, type JSX } from "react";
import { useCourseSlug } from "../../core/lesson-article/course-context.js";
import type { ArticleLayout } from "../../core/lesson-article/layout.js";
import { paneKey, type PaneTarget } from "../../core/lesson-article/stack.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { ThreadProps } from "../contract.js";
import { ArticleBlock } from "./article-block.js";
import { ArticleMargin } from "./article-margin.js";
import { ArticleStack } from "./article-stack.js";
import { ArticleToc } from "./article-toc.js";
import { ArticleTop } from "./article-top.js";
import { Markdown } from "./content.js";

interface AskPanels {
  cardN: number | null;
  collapsed: ReadonlySet<number>;
  opened: ReadonlySet<number>;
}

function emptyPanels(cardN: number | null): AskPanels {
  return { cardN, collapsed: new Set(), opened: new Set() };
}

export type TermClick = (term: string, subject: string | null, target: HTMLElement) => boolean;

export function ArticleColumn({
  article,
  layout,
  renderMessage,
  termClickRef,
}: {
  article: ArticleState;
  layout: ArticleLayout;
  renderMessage: ThreadProps["renderMessage"];
  termClickRef?: { current: TermClick | null };
}): JSX.Element | null {
  const view = article.view;
  const course = useCourseSlug();
  const current = view?.current ?? null;
  const cardN = current?.card.n ?? null;
  const [tocOpen, setTocOpen] = useState(false);
  const [panels, setPanels] = useState<AskPanels>(() => emptyPanels(cardN));
  const layoutRef = useRef<HTMLDivElement | null>(null);
  if (panels.cardN !== cardN) setPanels(emptyPanels(cardN));
  const active = panels.cardN === cardN ? panels : emptyPanels(cardN);
  const openAsk = useCallback(
    (paragraph: number): void => {
      setPanels((previous) => {
        const base = previous.cardN === cardN ? previous : emptyPanels(cardN);
        const collapsed = new Set(base.collapsed);
        collapsed.delete(paragraph);
        const opened = new Set(base.opened);
        opened.add(paragraph);
        return { cardN, collapsed, opened };
      });
    },
    [cardN],
  );
  const collapseAsk = useCallback(
    (paragraph: number): void => {
      setPanels((previous) => {
        const base = previous.cardN === cardN ? previous : emptyPanels(cardN);
        const collapsed = new Set(base.collapsed);
        collapsed.add(paragraph);
        const opened = new Set(base.opened);
        opened.delete(paragraph);
        return { cardN, collapsed, opened };
      });
    },
    [cardN],
  );
  const expandAsk = useCallback(
    (paragraph: number): void => {
      setPanels((previous) => {
        const base = previous.cardN === cardN ? previous : emptyPanels(cardN);
        const collapsed = new Set(base.collapsed);
        collapsed.delete(paragraph);
        const opened = new Set(base.opened);
        opened.add(paragraph);
        return { cardN, collapsed, opened };
      });
    },
    [cardN],
  );
  useLayoutEffect(() => {
    if (termClickRef === undefined) return;
    termClickRef.current = (term, subject, target) => {
      const pane = target.closest(".bear-article-pane");
      const host = pane?.closest(".bear-article-stack") ?? null;
      let index = -1;
      if (pane !== null && host !== null) {
        index = Array.from(host.querySelectorAll(".bear-article-pane")).indexOf(pane);
      }
      const next: PaneTarget = { kind: "term", term, subject };
      article.stack.open(next, index, `${index}:${paneKey(next)}`);
      return true;
    };
    return () => {
      termClickRef.current = null;
    };
  });
  if (view === null || current === null) return null;
  const isFirst = view.read.rows.length === 0 && view.read.hidden === 0;
  return (
    <div
      className="bear-article-layout"
      ref={layoutRef}
      data-stack={article.stack.panes.length > 0 ? "" : undefined}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || article.stack.panes.length === 0) return;
        event.preventDefault();
        article.stack.close(article.stack.panes.length - 1);
      }}
    >
      <div className="bear-article-main">
        <ArticleTop article={article} onToc={() => setTocOpen(true)} />
        {isFirst && layout.opening.length > 0 && (
          <div className="bear-article-opening">
            {layout.opening.map((markdown, i) => <Markdown key={i} markdown={markdown} />)}
          </div>
        )}
        <ArticleBlock article={article} onAsk={openAsk} />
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
      <ArticleMargin
        article={article}
        layout={layout}
        current={current}
        layoutRef={layoutRef}
        collapsed={active.collapsed}
        opened={active.opened}
        onCollapse={collapseAsk}
        onExpand={expandAsk}
      />
      <ArticleStack article={article} course={course} />
    </div>
  );
}
