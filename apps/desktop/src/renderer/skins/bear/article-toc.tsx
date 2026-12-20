import type { JSX } from "react";
import { Dialog as RadixDialog } from "radix-ui";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import type { ArticleLayout } from "../../core/lesson-article/layout.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { Markdown } from "./content.js";

const OPEN_TRANSITION: Transition = { type: "tween", duration: 0.24, ease: [0.2, 0.8, 0.2, 1] };
const CLOSE_TRANSITION: Transition = { type: "tween", duration: 0.18, ease: [0.4, 0, 1, 1] };

export function ArticleToc({
  open,
  onClose,
  article,
  layout,
}: {
  open: boolean;
  onClose: () => void;
  article: ArticleState;
  layout: ArticleLayout;
}): JSX.Element {
  const reduceMotion = useReducedMotion();
  const openTransition = reduceMotion ? { duration: 0 } : OPEN_TRANSITION;
  const closeTransition = reduceMotion ? { duration: 0 } : CLOSE_TRANSITION;
  const cards = article.view?.cards ?? [];
  const currentN = article.view?.current?.card.n ?? null;
  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => !next && onClose()} modal>
      <AnimatePresence>
        {open && (
          <RadixDialog.Portal forceMount>
            <RadixDialog.Overlay forceMount asChild>
              <motion.div
                className="bear-article-toc-scrim"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: openTransition }}
                exit={{ opacity: 0, transition: closeTransition }}
              />
            </RadixDialog.Overlay>
            <RadixDialog.Content forceMount asChild aria-describedby={undefined}>
              <motion.div
                className="bear-article-toc"
                initial={{ x: "-100%" }}
                animate={{ x: 0, transition: openTransition }}
                exit={{ x: "-100%", transition: closeTransition }}
              >
                <div className="bear-article-toc-top">
                  <RadixDialog.Title className="bear-article-toc-title">
                    {articleStrings.toc}
                  </RadixDialog.Title>
                  <button
                    type="button"
                    className="bear-article-toc-close"
                    aria-label={articleStrings.close}
                    onClick={onClose}
                  >
                    ✕
                  </button>
                </div>
                <div className="bear-article-toc-section">
                  <h3 className="bear-article-toc-heading">{articleStrings.tocOpening}</h3>
                  {layout.opening.map((paragraph, index) => (
                    <div className="bear-article-toc-opening" key={index}>
                      <Markdown markdown={paragraph} />
                    </div>
                  ))}
                </div>
                <div className="bear-article-toc-section">
                  <h3 className="bear-article-toc-heading">{articleStrings.tocCards}</h3>
                  <ol className="bear-article-toc-cards">
                    {cards.map((entry) => (
                      <li key={entry.card.n}>
                        <button
                          type="button"
                          className="bear-article-toc-card"
                          aria-current={entry.card.n === currentN ? "true" : undefined}
                          onClick={() => {
                            article.show(entry.card.n);
                            onClose();
                          }}
                        >
                          {entry.card.n} · {entry.card.title}
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              </motion.div>
            </RadixDialog.Content>
          </RadixDialog.Portal>
        )}
      </AnimatePresence>
    </RadixDialog.Root>
  );
}
