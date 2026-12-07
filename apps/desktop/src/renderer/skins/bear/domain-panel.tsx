/**
 * Bear 概念页阅读（ask-1207 ②）: the page a citation link opened, read beside the
 * conversation. The glossary and the 领域小结 left with the old left column — the
 * 问答 session now takes the whole centre, like a course session.
 */

import type { DomainPanelProps } from "../contract.js";
import { DomainReader } from "./domain-reader.js";

export function DomainPanel(props: DomainPanelProps) {
  return (
    <div className="bear-dp">
      <article className="bear-dp-main">
        <DomainReader domain={props.domain} renderMarkdown={props.renderMarkdown} />
      </article>
    </div>
  );
}
