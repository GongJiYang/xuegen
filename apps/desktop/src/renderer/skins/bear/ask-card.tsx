/**
 * The 「问你一下」 card under an assistant message (#196, design ask-user-1209 A).
 *
 * Waiting: the question, an optional why, the 2–4 options and a free-text box.
 * Answered: one folded line naming the question and the learner's answer.
 */

import { useState, type CSSProperties, type FormEvent, type ReactElement, type ReactNode } from "react";
import { askStrings } from "../../core/chat/ask-strings.js";
import type { AskCardSlot } from "../../core/chat/ask-context.js";
import { useAskDisabled } from "../../core/lesson-canvas/ask-availability.js";

export function AskCard({
  slot,
  dock = false,
  locked = false,
  wrote,
  style,
}: {
  slot: AskCardSlot;
  dock?: boolean;
  locked?: boolean;
  wrote?: ReactNode;
  style?: CSSProperties;
}): ReactElement {
  const [own, setOwn] = useState("");
  const disabled = useAskDisabled();
  const { card, onPick, onSend } = slot;

  if (card.state === "answered") {
    // 点选项发出的回答带「我选：」；折成一行时去掉，只留选了什么。
    const answer = card.answer ?? "";
    const shown = answer.startsWith(askStrings.answerPrefix)
      ? answer.slice(askStrings.answerPrefix.length)
      : answer;
    return (
      <p className="bear-ask bear-ask-done bear-card">
        {askStrings.answered} · {card.view.question}
        {shown !== "" && (
          <>
            {" → "}
            <b>{shown}</b>
          </>
        )}
      </p>
    );
  }

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const text = own.trim();
    if (text === "" || disabled) return;
    setOwn("");
    onSend(text);
  };

  return (
    <section
      className={dock ? "bear-ask bear-card bear-canvas-ask bear-canvas-ask-dock" : "bear-ask bear-card"}
      style={style}
      role="group"
      aria-label={askStrings.tag}
    >
      <div className="bear-ask-h">
        <span className="bear-ask-tag">{askStrings.tag}</span>
      </div>
      <p className="bear-ask-q">{card.view.question}</p>
      {card.view.why !== undefined && <p className="bear-ask-why">{card.view.why}</p>}
      {wrote}
      {card.view.options.map((option, index) => (
        <button
          key={`${index}-${option.label}`}
          type="button"
          className="bear-ask-opt bear-card bear-card--sm bear-card--pick"
          data-rec={option.recommended === true ? "" : undefined}
          disabled={locked || disabled}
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
      {!dock && (
        <form className="bear-ask-own" onSubmit={submit}>
          <input
            value={own}
            placeholder={askStrings.ownPlaceholder}
            onChange={(event) => setOwn(event.target.value)}
          />
        </form>
      )}
      <p className="bear-ask-foot">{dock ? askStrings.dockFoot : askStrings.foot}</p>
    </section>
  );
}
