import { navStrings } from "../../core/nav/strings.js";
import { learningStrings } from "../../core/learning/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";

export function courseSlugOf(key: string): string | null {
  const prefix = key.startsWith("course:") ? "course:" : key.startsWith("open:") ? "open:" : null;
  return prefix === null ? null : key.slice(prefix.length);
}

export const PAGE_TITLES: Record<Exclude<NavPage, "session">, string> = {
  planbook: navStrings.planbook,
  map: navStrings.map,
  shelf: navStrings.shelf,
  routine: navStrings.routine,
  subject: "",
  trash: "回收站",
  learning: learningStrings.title,
  canvas: canvasStrings.groupTitle,
};

