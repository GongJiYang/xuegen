import type { JSX } from "react";

export function ViewModeButton({
  pressed,
  onToggle,
  label,
  title,
  className,
}: {
  pressed: boolean;
  onToggle: () => void;
  label: string;
  title: string;
  className: string;
}): JSX.Element {
  return (
    <button
      type="button"
      className={className}
      aria-pressed={pressed}
      title={title}
      onClick={onToggle}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path
          d="M1 8s2.5-4.5 7-4.5S15 8 15 8s-2.5 4.5-7 4.5S1 8 1 8z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="8" cy="8" r="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
      {label}
    </button>
  );
}
