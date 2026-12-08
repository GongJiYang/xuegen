import type { PlanDraftPlace } from "@shared/plan-draft.js";
import type { PlanDraftCardView } from "./view.js";

export interface PlanDraftsPanel {
  cards: PlanDraftCardView[];
  /** 正在接受 / 丢掉的那张卡的 slug，否则 null。 */
  busy: string | null;
  error: { slug: string; message: string } | null;
  onAccept(slug: string, place: PlanDraftPlace): void;
  onDrop(slug: string): void;
}
/** ControlFeedView 上可选：总控对话末尾的课程草稿卡。 */
export interface PlanDraftsProps { planDrafts?: PlanDraftsPanel | undefined }
