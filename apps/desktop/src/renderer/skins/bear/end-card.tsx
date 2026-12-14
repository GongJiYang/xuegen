import { useContext, type ReactElement } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { endStrings } from "../../core/chat/end-strings.js";
import { endCardOf } from "../../core/chat/end-results.js";
import { strings } from "../../core/strings.js";

export function EndCard({ message, body }: { message: ChatMessage; body: string }): ReactElement {
  const scope = useContext(AskContext);
  const messages = scope?.messages ?? [];
  const found = messages.findIndex((entry) => entry.id === message.id);
  const view = endCardOf(body, messages, found === -1 ? messages.length : found);
  const undo = (): void => scope?.send(withActionMarker(strings.lesson.undoClosePrompt, "undo-close"));

  return (
    <section className="bear-end-card">
      <header>
        <b>{endStrings.title(view.lesson)}</b>
        <span className="bear-ri-grow" />
        <button type="button" className="bear-btn bear-ri-quiet" onClick={undo}>
          {endStrings.undo}
        </button>
      </header>
      {view.time !== null && (
        <p className="bear-end-row" data-ok="">
          ✓ {endStrings.recorded(view.time)}
        </p>
      )}
      {view.next !== null && (
        <p className="bear-end-row" data-ok="">
          ✓ {endStrings.next(view.next.id, view.next.date)}
        </p>
      )}
      <p
        className="bear-end-row"
        data-run={view.answering ? "" : undefined}
        data-ok={view.done ? "" : undefined}
      >
        {view.answering ? `◌ ${endStrings.working}` : `✓ ${endStrings.done}`}
      </p>
    </section>
  );
}
