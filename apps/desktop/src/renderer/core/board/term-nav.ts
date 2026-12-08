import type { ReaderNav } from "../../skins/contract.js";
import { strings } from "../strings.js";
import type { TermStop } from "./terms.js";

export const NO_NAMES: Record<string, string> = {};

/** 上一个 / 下一个 within the open term's course, in the block's order. */
export function termNav(
  trail: readonly TermStop[],
  path: string | null,
  names: Readonly<Record<string, string>>,
  open: (path: string, title: string) => void,
): ReaderNav | null {
  const current = trail.find((item) => item.path === path);
  if (current === undefined) return null;
  const course = trail.filter((item) => item.course === current.course);
  const at = course.indexOf(current);
  const step = (stop: TermStop | undefined) =>
    stop === undefined ? null : () => open(stop.path, stop.title);
  return {
    position: strings.feed.readerPosition(names[current.course] ?? "", at + 1, course.length),
    onPrev: step(course[at - 1]),
    onNext: step(course[at + 1]),
  };
}
