import { useCallback, useState } from "react";

export type NavPage = "session" | "planbook" | "map" | "shelf" | "routine" | "subject" | "trash" | "learning" | "canvas";

export const NAV_PAGE_KEY = "xuegen.nav.page";

const PAGES: readonly NavPage[] = ["session", "planbook", "map", "shelf", "routine", "subject", "trash", "learning", "canvas"];

/** Old archives stored the page as "cards"; the cards page is now 每日必做. */
export function normalizeNavPage(value: unknown): NavPage {
  if (value === "cards") return "routine";
  return typeof value === "string" && (PAGES as readonly string[]).includes(value)
    ? (value as NavPage)
    : "session";
}

function readPage(): NavPage {
  try {
    return normalizeNavPage(window.localStorage.getItem(NAV_PAGE_KEY));
  } catch {
    return "session";
  }
}

function writePage(page: NavPage): void {
  try {
    window.localStorage.setItem(NAV_PAGE_KEY, page);
  } catch {
    // Storage can be unavailable (private mode); the page still switches in memory.
  }
}

/** 侧栏当前页；"session" = 正在看的会话（总控即「今天」，或某门课）。 */
export function useNavPage(): [page: NavPage, setPage: (page: NavPage) => void] {
  const [page, setPageState] = useState<NavPage>(readPage);
  const setPage = useCallback((next: NavPage): void => {
    setPageState(next);
    writePage(next);
  }, []);
  return [page, setPage];
}
