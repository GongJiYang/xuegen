import type { TrashedSubject } from "@shared/sidebar-layout.js";

export interface SubjectTrashView {
  status: "loading" | "ready";
  entries: TrashedSubject[];
  restoring: string | null;
  errors: Record<string, string>;
  restore(id: string): Promise<boolean>;
}
