import type { KeyboardEvent as ReactKeyboardEvent, ReactElement } from "react";
import { motion, useReducedMotion, type Transition } from "motion/react";
import { useAskDisabled } from "../../core/lesson-canvas/ask-availability.js";
import { DUR, EASE_EM } from "./motion-tokens.js";

const SEG_TRANSITION: Transition = { type: "tween", duration: DUR.enter, ease: EASE_EM };

export function Seg({
  name,
  label,
  options,
  value,
  onChange,
  disabled = false,
  arrowKeys = false,
}: {
  name: string;
  label: string;
  options: readonly string[];
  value: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
  arrowKeys?: boolean;
}): ReactElement {
  const reduceMotion = useReducedMotion() === true;
  const askDisabled = useAskDisabled();
  const isDisabled = askDisabled || disabled;
  const onKeyDown =
    arrowKeys && !isDisabled
      ? (event: ReactKeyboardEvent<HTMLSpanElement>): void => {
          if (
            event.key !== "ArrowLeft" &&
            event.key !== "ArrowRight" &&
            event.key !== "ArrowUp" &&
            event.key !== "ArrowDown"
          ) {
            return;
          }
          const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
          const target = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[role="radio"]') : null;
          const current = target === null ? -1 : buttons.indexOf(target);
          const from = current === -1 ? Math.max(0, options.indexOf(value ?? "")) : current;
          const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
          const next = (from + delta + options.length) % options.length;
          const nextOption = options[next];
          if (nextOption === undefined) return;
          event.preventDefault();
          event.stopPropagation();
          onChange(nextOption);
          buttons[next]?.focus();
        }
      : undefined;
  return (
    <span className="bear-end-seg" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          className="bear-end-seg-btn"
          disabled={isDisabled}
          onClick={() => onChange(option)}
        >
          {value === option && (
            <motion.span
              className="bear-end-seg-pill"
              layoutId={`bear-end-seg-${name}`}
              transition={reduceMotion ? { duration: 0 } : SEG_TRANSITION}
            />
          )}
          <span className="bear-end-seg-text">{option}</span>
        </button>
      ))}
    </span>
  );
}
