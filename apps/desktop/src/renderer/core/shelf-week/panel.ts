/** 书房「这周每天读多少页」给皮肤的字段（`ControlPanelProps` 里可选）。 */
import type { ShelfWeekView } from "./view.js";

/** Optional on ControlPanelProps: the 书房 block's week strip; null while loading or on error (the strip is then not drawn). */
export interface ShelfWeekProps { shelfWeek?: ShelfWeekView | null | undefined }
