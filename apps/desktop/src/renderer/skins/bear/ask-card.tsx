/**
 * The 「问你一下」 card under an assistant message (#196, design ask-user-1209 A).
 *
 * Waiting: the question, an optional why, the 2–4 options and a free-text box.
 * Answered: one folded line naming the question and the learner's answer.
 */

import { useState, type FormEvent, type ReactElement } from "react";
import { askStrings } from "../../core/chat/ask-strings.js";
import type { AskCardSlot } from "../../core/chat/ask-context.js";

export function AskCard({ slot }: { slot: AskCardSlot }): ReactElement {
  const [own, setOwn] = useState("");
  const { card, onPick, onSend } = slot;

  if (card.state === "answered") {
    return (
      <p className="bear-ask bear-ask-done">
        {askStrings.answered} · {card.view.question}
        {card.answer !== null && card.answer !== "" && (
          <>
            {" → "}
            <b>{card.answer}</b>
          </>
        )}
      </p>
    );
  }

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const text = own.trim();
    if (text === "") return;
    setOwn("");
    onSend(text);
  };

  return (
    <section className="bear-ask" role="group" aria-label={askStrings.tag}>
      <div className="bear-ask-h">
        <span className="bear-ask-tag">{askStrings.tag}</span>
      </div>
      <p className="bear-ask-q">{card.view.question}</p>
      {card.view.why !== undefined && <p className="bear-ask-why">{card.view.why}</p>}
      {card.view.options.map((option, index) => (
        <button
          key={`${index}-${option.label}`}
          type="button"
          className="bear-ask-opt"
          data-rec={option.recommended === true ? "" : undefined}
          onClick={() => onPick(option)}
        >
          <span className="bear-ask-k">{index + 1}</span>
          <span>
            {option.label}
            {option.recommended === true && askStrings.recommended}
            {option.detail !== undefined && <span className="bear-ask-d">{option.detail}</span>}
          </span>
        </button>
      ))}
      <form className="bear-ask-own" onSubmit={submit}>
        <input
          value={own}
          placeholder={askStrings.ownPlaceholder}
          onChange={(event) => setOwn(event.target.value)}
        />
      </form>
      <p className="bear-ask-foot">{askStrings.foot}</p>
    </section>
  );
}
