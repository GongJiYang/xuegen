import { useState } from "react";

export type NavPage = "session" | "planbook" | "shelf" | "domain" | "cards" | "subject";

/** 侧栏当前页；"session" = 正在看的会话（总控即「今天」，或某门课）。不落盘，开学根默认 "session"。 */
export function useNavPage(): [page: NavPage, setPage: (page: NavPage) => void] {
  return useState<NavPage>("session");
}
