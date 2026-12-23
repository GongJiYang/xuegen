import { createContext } from "react";

/** 总控面板这一页画哪几块：all = 不在侧栏里（专注模式等，照旧全画）。 */
export type NavSection = "all" | "today" | "planbook" | "map" | "shelf" | "routine" | "subject" | "trash" | "learning" | "canvas";

export const NavSectionContext = createContext<NavSection>("all");

/** 某块在这一页要不要画。 */
export function showBlock(
  section: NavSection,
  block: "strip" | "today" | "week" | "domain" | "progress" | "shelf" | "routine" | "cards",
): boolean {
  switch (section) {
    case "all":
      return block !== "routine";
    case "today":
      return block === "today";
    case "planbook":
      return block === "week" || block === "progress";
    case "shelf":
      return block === "shelf";
    case "routine":
      return block === "routine";
    case "map":
      return false;
    case "subject":
      return false;
    case "trash":
      return false;
    case "learning":
      return false;
    case "canvas":
      return false;
  }
}
