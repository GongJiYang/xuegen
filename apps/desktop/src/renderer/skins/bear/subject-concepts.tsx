/** 科目页「知识点」页签：左列知识点、出处、哪次课；右边读概念页。 */

import { useMemo, useState, type ReactNode } from "react";
import type { DomainState } from "../../core/board/use-domain.js";
import { subjectStrings } from "../../core/subject/strings.js";
import type { ConceptRow } from "../../core/subject/concept-rows.js";
import { DomainReader } from "./domain-reader.js";

export function SubjectConcepts(props: {
  rows: ConceptRow[];
  domain: DomainState;
  renderMarkdown(markdown: string): ReactNode;
}): ReactNode {
  const { rows, domain, renderMarkdown } = props;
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
        </div>
        {filtered.map((row) => (
          <button
            key={row.path}
            type="button"
            className={`bear-sp-krow${domain.page?.path === row.path ? " is-on" : ""}`}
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
            <span className="bear-sp-ktitle">{row.title}</span>
            <span className={`bear-sp-cite${row.noPages ? " is-warn" : ""}`}>
              {row.noPages ? subjectStrings.noPages : row.cites}
            </span>
            <span className="bear-sp-lesson">{row.lesson}</span>
          </button>
        ))}
      </div>
      <div className="bear-sp-reader">
        <DomainReader domain={domain} renderMarkdown={renderMarkdown} />
      </div>
    </div>
  );
}
