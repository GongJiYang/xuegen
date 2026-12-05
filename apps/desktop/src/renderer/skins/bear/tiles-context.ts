import { createContext } from "react";
import type { PanelTile } from "../../core/board/panel.js";

/** 总控面板把统计数字发给侧栏（面板只在总控会话里挂着，侧栏记住最后一次）。 */
export const TilesSinkContext = createContext<((tiles: PanelTile[]) => void) | null>(null);
