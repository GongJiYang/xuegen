/** 多学 / 补课重排：`course-schedule.mjs compact` 的协议类型。 */

/** One lesson whose date changed (`course-schedule.mjs compact` 的 moves). */
export interface CourseCompactMove {
  id: string;
  from: string;
  to: string;
}

/** One schedule row as compact reports it. */
export interface CourseCompactRow {
  id: string;
  date: string;
  kind: "new" | "review" | "flex";
  content: string;
  material: string;
  doneWhen: string;
}

/** `course-schedule.mjs compact --json` 的输出：预览与写入共用。 */
export interface CourseCompactResult {
  ok: true;
  today: string;
  keepDates: boolean;
  moves: CourseCompactMove[];
  /** 排紧前的结课日。 */
  endBefore: string;
  /** 排紧后的结课日（已学完的课次不算）。 */
  endAfter: string;
  /** 排紧后空出的上课日，给计划本标「空出」。 */
  freed: string[];
  /** 下一节没学的新课（讲了一半的优先）；全学完为 null。 */
  next: { id: string; content: string } | null;
  rows: CourseCompactRow[];
  written: boolean;
}

/** 预览（只读）与确认（写）：`keepDates` 是「日期不动」。 */
export type CourseCompactRequest =
  | { kind: "course.compactPreview"; slug: string; today: string; keepDates?: boolean }
  | { kind: "course.compactApply"; slug: string; today: string; keepDates?: boolean };

export interface CourseCompactResponseMap {
  "course.compactPreview": CourseCompactResult;
  "course.compactApply": CourseCompactResult;
}
