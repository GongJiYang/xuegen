/** 科目页「知识点」页签：左列知识点、出处、哪次课；右边读概念页。 */

import { useMemo, useState, type ReactNode } from "react";
import type { DomainState } from "../../core/board/use-domain.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { readingStrings } from "../../core/content/reading-strings.js";
import type { ConceptRow } from "../../core/subject/concept-rows.js";
import { DomainReader } from "./domain-reader.js";
import { InlineText } from "./inline-text.js";

export function SubjectConcepts(props: {
  rows: ConceptRow[];
  domain: DomainState;
  onAsk(question: string): void;
  renderMarkdown(markdown: string): ReactNode;
}): ReactNode {
  const { rows, domain, onAsk, renderMarkdown } = props;
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const filtered = useMemo(
    () => (needle === "" ? rows : rows.filter((row) => row.title.toLowerCase().includes(needle))),
    [rows, needle],
  );
  return (
    <div className="bear-sp-concepts">
      <div className="bear-sp-klist">
        <input
          className="bear-dp-find"
          type="search"
          placeholder={subjectStrings.searchConcepts}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="bear-sp-khead" aria-hidden="true">
          <span>{subjectStrings.knowledge}</span>
          <span>{subjectStrings.cite}</span>
          <span>{subjectStrings.whichLesson}</span>
          <span />
        </div>
        {filtered.map((row) => (
          <div
            key={row.path}
            className={`bear-sp-krowline${domain.page?.path === row.path ? " is-on" : ""}`}
          >
            <button
              type="button"
              className="bear-sp-krow"
              onClick={() => {
                for (const section of domain.sections) {
                  const entry = section.entries.find(
                    (candidate) => candidate.kind === "page" && candidate.path === row.path,
                  );
                  if (entry !== undefined) {
                    domain.openPage(entry, section.label);
                    return;
                  }
                }
              }}
            >
              <span className="bear-sp-ktitle">
                <InlineText text={row.title} />
              </span>
              <span className={`bear-sp-cite${row.noPages ? " is-warn" : ""}`}>
                {row.noPages ? subjectStrings.noPages : row.cites}
              </span>
              <span className="bear-sp-lesson">{row.lesson}</span>
            </button>
            <button
              type="button"
              className="bear-btn bear-btn-ghost"
              onClick={() => onAsk(readingStrings.findPrompt(row.title))}
            >
              {readingStrings.find}
            </button>
          </div>
        ))}
      </div>
      <div className="bear-sp-reader">
        <DomainReader domain={domain} renderMarkdown={renderMarkdown} />
      </div>
    </div>
  );
}
