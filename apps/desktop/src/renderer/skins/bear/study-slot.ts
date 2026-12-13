/**
 * The third `.bear-app` column the 学习栏 portals into (lesson-layout-1206 ①④).
 *
 * The shell renders the slot and provides the element; `StudyPanel` renders its
 * card through `createPortal` when it has one. A skin/layout without the slot
 * (focus mode, bare, chicago) leaves this null and the panel stays in the thread.
 */
import { createContext } from "react";

export const StudySlotContext = createContext<HTMLElement | null>(null);

export type StudyTab = "defs" | "questions" | "terms" | "structure";

export interface StudyTabRequest {
  tab: StudyTab;
  nonce: number;
}

export interface StudyTabSwitch {
  request: StudyTabRequest | null;
  open(tab: StudyTab): void;
}

export const StudyTabSwitchContext = createContext<StudyTabSwitch | null>(null);
