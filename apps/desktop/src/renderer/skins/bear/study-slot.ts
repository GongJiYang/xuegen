/**
 * The third `.bear-app` column the 学习栏 portals into (lesson-layout-1206 ①④).
 *
 * The shell renders the slot and provides the element; `StudyPanel` renders its
 * card through `createPortal` when it has one. A skin/layout without the slot
 * (focus mode, bare, chicago) leaves this null and the panel stays in the thread.
 */
import { createContext } from "react";

export const StudySlotContext = createContext<HTMLElement | null>(null);
