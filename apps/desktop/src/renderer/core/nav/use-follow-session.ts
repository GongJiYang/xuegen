import { useEffect, useRef } from "react";
import type { NavPage } from "./use-nav-page.js";

/** 在侧栏页上时，页里的入口打开了别的会话（总控不再是当前会话）→ 自动回到会话页。 */
export function useFollowSession(todayActive: boolean, page: NavPage, setPage: (page: NavPage) => void): void {
  const prev = useRef(todayActive);
  useEffect(() => {
    const was = prev.current;
    prev.current = todayActive;
    if (was && !todayActive && page !== "session") setPage("session");
  }, [todayActive, page, setPage]);
}
