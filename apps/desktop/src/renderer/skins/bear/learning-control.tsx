import type { KeyboardEvent, ReactElement } from "react";
import type { LearningKey, LearningValueMap } from "@shared/learning-flow/settings.js";
import { learningStrings } from "../../core/learning/strings.js";
import type { LearningRow } from "../../core/learning/view.js";
import { useLearningControl } from "../../core/settings/learning-context.js";

type LearningValue = LearningValueMap[LearningKey];

export function LearningControl({ row }: { row: LearningRow }): ReactElement {
  const { set } = useLearningControl();
  if (row.kind === "toggle") {
    return (
      <button
        type="button"
        className="bear-switch"
        role="switch"
        aria-checked={row.value}
        aria-label={row.title}
        disabled={row.locked}
        onClick={() => set(row.key, !row.value)}
      />
    );
  }
  if (row.kind === "choice") {
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const buttons = Array.from(
        event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'),
      );
      const current = buttons.indexOf(event.target as HTMLButtonElement);
      if (current === -1) return;
      event.preventDefault();
      const delta = event.key === "ArrowRight" ? 1 : -1;
      const next = buttons[(current + delta + buttons.length) % buttons.length];
      if (next === undefined) return;
      next.focus();
      const value = next.dataset["value"];
      if (value !== undefined) set(row.key, value as LearningValue);
    };
    return (
      <div
        className="bear-chip-group bear-learning-seg"
        role="radiogroup"
        aria-label={row.title}
        onKeyDown={onKeyDown}
      >
        {row.options.map((option) => {
          const checked = option.value === row.value;
          return (
            <button
              key={option.value}
              type="button"
              className={"bear-chip" + (checked ? " is-on" : "")}
              role="radio"
              aria-checked={checked}
              data-value={option.value}
              disabled={row.locked}
              onClick={() => set(row.key, option.value as LearningValue)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    );
  }
  const atMin = row.value <= row.min;
  const atMax = row.value >= row.max;
  return (
    <span className="bear-learning-step">
      <button
        type="button"
        className="bear-btn bear-btn-secondary"
        aria-label={learningStrings.lessPages(row.increment)}
        disabled={row.locked}
        aria-disabled={atMin ? true : undefined}
        onClick={() => {
          if (row.locked || atMin) return;
          set(row.key, row.value - row.increment);
        }}
      >
        −
      </button>
      <output>{learningStrings.pages(row.value)}</output>
      <button
        type="button"
        className="bear-btn bear-btn-secondary"
        aria-label={learningStrings.morePages(row.increment)}
        disabled={row.locked}
        aria-disabled={atMax ? true : undefined}
        onClick={() => {
          if (row.locked || atMax) return;
          set(row.key, row.value + row.increment);
        }}
      >
        ＋
      </button>
    </span>
  );
}
