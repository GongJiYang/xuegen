import type { ShelfDraftOptionKind } from "@shared/shelf-draft.js";
import type { DraftCardView } from "./view.js";

export interface DraftsPanel {
  cards: DraftCardView[];
  /** slug of the card whose accept / drop is in flight, else null. */
  busy: string | null;
  /** The last failure, shown on that card. */
  error: { slug: string; message: string } | null;
  onAccept(slug: string, option: ShelfDraftOptionKind): void;
  onDrop(slug: string): void;
}
/** Optional on ControlFeedView: the 加书 draft cards at the end of the 总控 feed. */
export interface ShelfDraftsProps { drafts?: DraftsPanel | undefined }
