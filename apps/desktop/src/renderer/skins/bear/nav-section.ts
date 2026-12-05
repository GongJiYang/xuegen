import { createContext } from "react";

/** 总控面板这一页画哪几块：all = 不在侧栏里（专注模式等，照旧全画）。 */
export type NavSection = "all" | "today" | "planbook" | "shelf" | "domain" | "cards";

export const NavSectionContext = createContext<NavSection>("all");

/** 某块在这一页要不要画。 */
export function showBlock(
  section: NavSection,
  block: "strip" | "today" | "week" | "domain" | "progress" | "shelf" | "cards",
): boolean {
  switch (section) {
    case "all":
      return true;
    case "today":
      return block === "strip" || block === "today";
    case "planbook":
      return block === "week" || block === "progress";
    case "shelf":
      return block === "shelf";
    case "domain":
      return block === "domain";
    case "cards":
      return block === "cards";
  }
}
