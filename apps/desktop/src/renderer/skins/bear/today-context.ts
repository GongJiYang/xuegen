import { createContext, type ReactNode } from "react";

/** 今天页：Thread 在对话最上面画这一块（总控面板的「今天」那块）；null = 不在今天页。 */
export const TodayCardContext = createContext<ReactNode | null>(null);
