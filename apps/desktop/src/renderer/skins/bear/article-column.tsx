import { useCallback, useRef, useState, type JSX } from "react";
import type { ArticleLayout } from "../../core/lesson-article/layout.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { ThreadProps } from "../contract.js";
import { ArticleBlock } from "./article-block.js";
import { ArticleMargin } from "./article-margin.js";
import { ArticleToc } from "./article-toc.js";
import { ArticleTop } from "./article-top.js";

interface AskPanels {
  cardN: number | null;
  collapsed: ReadonlySet<number>;
  opened: ReadonlySet<number>;
}

function emptyPanels(cardN: number | null): AskPanels {
  return { cardN, collapsed: new Set(), opened: new Set() };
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
  const view = article.view;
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
  if (view === null || current === null) return null;
  return (
    <div className="bear-article-layout" ref={layoutRef}>
      <div className="bear-article-main">
        <ArticleTop article={article} onToc={() => setTocOpen(true)} />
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
    </div>
  );
}
