/** 读书重设计（reading-redesign-1203）给总控面板的字段，`ControlPanelProps` 里都可选。 */
import type { PaperList, PaperPriority, ShelfCards, ShelfMode } from "@shared/shelf-reading.js";
export type { BookThreadProps } from "../shelf-book/book-view.js";

export interface ShelfReadingProps {
  /** 书房·论文：待读 / 读完；加载中或出错为 null（论文栏写「加载中」）。 */
  papers?: PaperList | null | undefined;
  /** 改读法（自己读 / 代读 / 跟课读），直接写书页，不经总控。 */
  onSetMode?: ((slug: string, mode: ShelfMode) => void) | undefined;
  /** 做卡开关，直接写书页。 */
  onSetCards?: ((slug: string, cards: ShelfCards) => void) | undefined;
  onPaperPriority?: ((slug: string, priority: PaperPriority) => void) | undefined;
  onPaperCards?: ((slug: string, cards: ShelfCards) => void) | undefined;
  onPaperDrop?: ((slug: string) => void) | undefined;
  /** 看代读书第 index 段的要点（阅读框）。 */
  onViewDigest?: ((slug: string, short: string, index: number) => void) | undefined;
  /** 看论文要点（打开它的 sources 页）。 */
  onViewPaper?: ((slug: string, title: string) => void) | undefined;
}
