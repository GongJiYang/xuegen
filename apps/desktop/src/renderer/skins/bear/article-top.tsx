import { useRef, type JSX } from "react";
import { articleProgress } from "../../core/lesson-article/progress.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { useMotion } from "../../core/motion/index.js";
import { bearMotion } from "./motion.js";

export function ArticleTop({
  article,
  onToc,
}: {
  article: ArticleState;
  onToc: () => void;
}): JSX.Element | null {
  const currentRef = useRef<HTMLButtonElement | null>(null);
  const progress = article.view === null ? null : articleProgress(article.view);
  const n = progress?.n ?? null;
  useMotion(bearMotion, "progress", currentRef, [n]);
  if (progress === null) return null;
  return (
    <div className="bear-article-top">
      <span className="bear-article-progress">{articleStrings.progress(progress.n, progress.total)}</span>
      <ol className="bear-article-dots">
        {progress.dots.map((dot) => (
          <li key={dot.n}>
            <button
              type="button"
              className="bear-article-dot"
              data-state={dot.state}
              aria-label={articleStrings.cardLabel(dot.n)}
              disabled={dot.state === "todo"}
              ref={dot.state === "current" ? currentRef : undefined}
              onClick={() => article.show(dot.n)}
            />
          </li>
        ))}
      </ol>
      <button type="button" className="bear-link bear-article-toc-open" onClick={onToc}>
        {articleStrings.toc}
      </button>
    </div>
  );
}
