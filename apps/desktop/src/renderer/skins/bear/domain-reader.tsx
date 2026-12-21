/**
 * The concept page a 领域 reader shows: crumb, title, body, the prev / next
 * buttons and the Obsidian link. Shared by the 领域 page and the subject page's
 * 知识点 tab so both read a page the same way.
 */

import { useEffect, type ReactNode } from "react";
import type { DomainState } from "../../core/board/use-domain.js";
import { strings } from "../../core/strings.js";

/** True when the event comes from a field, where ← → belong to the caret. */
function inField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
}

export function DomainReader(props: {
  domain: DomainState;
  renderMarkdown(markdown: string): ReactNode;
}): ReactNode {
  const { domain, renderMarkdown } = props;
  const page = domain.page;

  // ← → walk the filtered list, the same keys the 总控 wide reader uses.
  useEffect(() => {
    if (page === null) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey || inField(event.target)) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      domain.step(event.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [page, domain]);

  if (page === null) return null;
  return (
    <>
      <p className="bear-dp-crumb">{page.crumb}</p>
      <h2 className="bear-dp-title">{page.title}</h2>
      {page.error !== null ? (
        <p className="bear-dp-note" role="alert">
          {page.error}
        </p>
      ) : page.markdown === null ? (
        <p className="bear-dp-note">{strings.domain.pageLoading}</p>
      ) : (
        <div className="bear-dp-body">{renderMarkdown(page.markdown)}</div>
      )}
      <nav className="bear-dp-nav">
        <button type="button" className="bear-link bear-link--md" onClick={domain.closePage}>
          {strings.domain.back}
        </button>
        <button type="button" className="bear-link bear-link--md" onClick={() => domain.step(-1)}>
          {strings.feed.readerPrev}
        </button>
        <button type="button" className="bear-link bear-link--md" onClick={() => domain.step(1)}>
          {strings.feed.readerNext}
        </button>
        <a className="bear-link bear-link--md" href={page.external}>
          {strings.feed.openInObsidian}
        </a>
      </nav>
    </>
  );
}
