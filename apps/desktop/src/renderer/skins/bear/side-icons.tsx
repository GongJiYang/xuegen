import type { ReactElement } from "react";

type IconProps = { size?: number };

function icon(size: number, children: ReactElement): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

export function IconHome({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <path
      d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />,
  );
}

export function IconCalendar({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </>,
  );
}

export function IconBook({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <path
      d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />,
  );
}

export function IconBookOpen({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <path
      d="M12 6.5C10 5 7 4.5 3.5 4.5v13.5c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2V4.5C17 4.5 14 5 12 6.5zM12 6.5V20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />,
  );
}

export function IconRoutine({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M8 12.5l2.6 2.6L16 9.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>,
  );
}

export function IconMap({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <>
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </>,
  );
}

export function IconGear({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <>
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </>,
  );
}

export function IconPlus({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />,
  );
}

export function IconCanvas({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <>
      <rect x="3" y="5" width="7" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <rect x="14" y="13" width="7" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <line x1="10" y1="8" x2="14" y2="16" stroke="currentColor" strokeWidth="1.6" />
    </>,
  );
}

export function IconChevron({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <path
      d="m7 10 5 5 5-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />,
  );
}

export function IconAreas({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <>
      <path d="M12 4 4 8l8 4 8-4z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="m4 12 8 4 8-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="m4 16 8 4 8-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </>,
  );
}

export function IconChat({ size = 16 }: IconProps): ReactElement {
  return icon(
    size,
    <path
      d="M4 5.500h16v10H9l-5 4z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />,
  );
}
