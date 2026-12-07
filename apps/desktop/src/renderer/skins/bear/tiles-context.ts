import { createContext } from "react";
import type { PanelTile } from "../../core/board/panel.js";

/** 总控面板把统计数字发给侧栏（面板只在总控会话里挂着，侧栏记住最后一次）。 */
export const TilesSinkContext = createContext<((tiles: PanelTile[]) => void) | null>(null);

/** 总控面板把科目列表和「打开这一科」发给侧栏（科目文件夹的「在 X 里问」）。 */
export interface DomainsSink {
  domains: { id: string; title: string; courses?: string[] }[];
  open(id: string): void;
}

export const DomainsSinkContext = createContext<((value: DomainsSink) => void) | null>(null);

/** 外壳给侧栏页用的跳转：打开科目页、回到总控对话（书房页「科目页 →」「和总控说 →」）。 */
export interface ShellNav {
  openSubject(id: string): void;
  openChat(): void;
}

export const ShellNavContext = createContext<ShellNav | null>(null);
