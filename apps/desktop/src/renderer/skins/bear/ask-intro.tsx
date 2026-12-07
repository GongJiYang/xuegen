/**
 * Bear 问答会话顶上（ask-1207 ①）: the scope line, and — while nothing has been
 * asked — the three 问法 the subject's newest concept pages suggest.
 *
 * 「知识点表 →」 lands in 2/2 together with the subject page's 知识点 tab, so the
 * button is not drawn here yet.
 */

import type { AskIntroProps } from "../../core/domain/ask-intro.js";
import { askStrings } from "../../core/domain/ask-strings.js";

export function AskIntro(props: AskIntroProps) {
  const { title, scope, suggestions, empty, onAsk } = props;
  return (
    <div className="bear-ask">
      <p className="bear-ask-scope">
        <span className="bear-ask-pill">{askStrings.scopePill}</span>
        {scope}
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
                  className="bear-ask-chip"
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
