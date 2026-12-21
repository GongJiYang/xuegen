/**
 * Bear 问答会话顶上（ask-1207 ①）: the scope line, the 「知识点表 →」 jump back to
 * the subject page, and — while nothing has been asked — the three 问法 the
 * subject's newest concept pages suggest.
 */

import { useContext } from "react";
import type { AskIntroProps } from "../../core/domain/ask-intro.js";
import { askStrings } from "../../core/domain/ask-strings.js";
import { ShellNavContext } from "./tiles-context.js";

export function AskIntro(props: AskIntroProps) {
  const { title, subjectId, scope, suggestions, empty, onAsk } = props;
  const nav = useContext(ShellNavContext);
  return (
    <div className="bear-ask">
      <p className="bear-ask-scope">
        <span className="bear-ask-pill">{askStrings.scopePill}</span>
        {scope}
        {nav !== null && (
          <button
            type="button"
            className="bear-link bear-link--soft bear-ask-concepts"
            onClick={() => nav.openSubject(subjectId, "concepts")}
          >
            {askStrings.concepts}
          </button>
        )}
      </p>
      {empty && (
        <div className="bear-ask-empty">
          <p className="bear-ask-empty-title">{askStrings.emptyTitle(title)}</p>
          <p className="bear-ask-empty-note">{askStrings.emptyNote}</p>
          {suggestions.length > 0 && (
            <div className="bear-ask-chips">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="bear-chip bear-ask-chip"
                  onClick={() => onAsk(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
