import { useEffect, useRef, useState, type JSX } from "react";
import type { Root as HastRoot, RootContent } from "hast";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { CheckStatus } from "../../core/lesson-article/card-check.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { NodeArticle } from "../../core/lesson-article/use-article.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { markdownToHast } from "../../core/content/markdown-to-hast.js";
import { Markdown } from "./content.js";
import { useArticleMarks } from "./article-links.js";

function textOf(node: RootContent | HastRoot): string {
  if (node.type === "text") return node.value;
  if ("children" in node) return node.children.map(textOf).join("");
  return "";
}

function plainQuestion(markdown: string): string {
  return textOf(markdownToHast(markdown)).replace(/\s+/g, " ").trim();
}

function isVerdict(status: CheckStatus): status is "right" | "partial" | "wrong" {
  return status === "right" || status === "partial" || status === "wrong";
}

export function CanvasThink({
  article,
  card,
}: {
  article: NodeArticle;
  card: ArticleCard;
}): JSX.Element | null {
  const question = card.card.check ?? null;
  const check = question === null ? null : article.checks.get(card.card.n, question);
  const marks = useArticleMarks(card.card, question, check?.hints);
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const status = check?.status ?? null;
  const open = expanded || (status !== null && status !== "idle");
  useEffect(() => {
    if (!open) return;
    if (status !== "idle" && status !== "failed") return;
    inputRef.current?.focus();
  }, [open, status]);
  if (question === null || check === null) return null;
  const n = card.card.n;
  return (
    <div className="bear-think" data-status={check.status}>
      {!open ? (
        <button type="button" className="bear-think-toggle" aria-expanded="false" onClick={() => setExpanded(true)}>
          <span className="bear-think-label">{canvasStrings.think}</span>
          <span className="bear-think-q">{plainQuestion(question)}</span>
          <span className="bear-think-chev" aria-hidden="true">›</span>
        </button>
      ) : (
        <>
          <div className="bear-think-label">{canvasStrings.think}</div>
          <div className="bear-think-full">
            <Markdown markdown={question} terms={marks?.sets[card.card.paragraphs.length] ?? null} index={marks?.index ?? null} />
          </div>
          {check.hints.map((hint, index) => (
            <div className="bear-think-hint" key={index}>
              {canvasStrings.hintPrefix}
              <Markdown markdown={hint} terms={marks?.sets[card.card.paragraphs.length + 1 + index] ?? null} index={marks?.index ?? null} />
            </div>
          ))}
          {(check.status === "idle" || check.status === "failed") && (
            <div className="bear-think-row">
              <input
                ref={inputRef}
                className="bear-input bear-textarea--body bear-think-input"
                placeholder={canvasStrings.thinkPlaceholder}
                value={check.draft}
                onChange={(event) => article.checks.setDraft(n, question, event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    article.checks.submit(n, question);
                  }
                }}
              />
              <button
                type="button"
                className="bear-link bear-link--soft bear-link--md"
                disabled={check.hinting}
                onClick={() => article.checks.hint(n, question)}
              >
                {articleStrings.hint}
              </button>
              <button type="button" className="bear-link bear-link--soft bear-link--md" onClick={() => article.checks.skip(n, question)}>
                {articleStrings.skip}
              </button>
              <button
                type="button"
                className="bear-think-send bear-btn bear-btn-primary"
                disabled={check.draft.trim() === ""}
                onClick={() => article.checks.submit(n, question)}
              >
                {check.status === "failed" ? articleStrings.retry : articleStrings.submit}
              </button>
            </div>
          )}
          {check.status === "failed" && check.feedback !== null && (
            <p className="bear-think-error">{check.feedback}</p>
          )}
          {check.status === "grading" && (
            <p className="bear-think-wait">
              <span className="bear-spin" aria-hidden="true" />
              {articleStrings.grading}
            </p>
          )}
          {isVerdict(check.status) && (
            <>
              <div className="bear-think-res">
                <span className="bear-think-verdict" data-status={check.status}>
                  {articleStrings.verdict[check.status]}
                </span>
                <span>{check.answer ?? check.draft}</span>
              </div>
              <div className="bear-think-fb">
                <Markdown markdown={check.feedback ?? ""} />
              </div>
            </>
          )}
          {check.status === "skipped" && <p className="bear-think-wait">{articleStrings.skipped}</p>}
        </>
      )}
    </div>
  );
}
