/** 今天这节 / 下一节 / 默认那节：`course-today.mjs --vault` 的协议类型。 */

/** One schedule row as `lessonToday` reports it: the schedule `date`, original `plannedDate`. */
export interface CourseTodayLesson {
  id: string;
  /** 排期表上的日期（没学的留在原来那天）。 */
  date: string;
  /** 原排日（与 `date` 相同，保留旧字段名）。 */
  plannedDate: string;
  kind: "new" | "review" | "flex";
  content: string;
  material: string;
  doneWhen: string;
  done: boolean;
}

export interface CourseTodayWeek {
  from: string;
  to: string;
  lessons: { id: string; content: string; done: boolean }[];
  doneCount: number;
  plannedCount: number;
  label: string;
  cycleWeek: number | null;
}

/** One course's 今天这节 / 下一节 / 默认那节, from `course-today.mjs --vault --json`. */
export interface CourseToday {
  slug: string;
  title: string;
  /** 课程页有没有 `## 计划表`；没有就一切课次为 null。 */
  hasSchedule: boolean;
  /** Key Facts 写了「状态：停用」；停用课不给课次，界面也不列它。 */
  archived: boolean;
  /** 今天这节：原排今天且没学的新课，否则 null。 */
  todayLesson: CourseTodayLesson | null;
  /** 下一节：最早一节没学的新课（讲了一半的优先；今天该学的在内）；全学完为 null。 */
  nextLesson: CourseTodayLesson | null;
  /** 默认开哪节：讲了一半的 → 今天这节 → 下一节 → null。 */
  defaultLesson: CourseTodayLesson | null;
  /** 下一节之后那节，冒烟用（下课卡「下一节」取 nextLesson，不用它）。 */
  upcoming: CourseTodayLesson | null;
  /** 原排落在今天的课次（含已完成，`done` 区分）。 */
  plannedToday: CourseTodayLesson[];
  /** 原排日在今天之前、还没学的新课（按原排日升序）。 */
  overdue: CourseTodayLesson[];
  week?: CourseTodayWeek | null;
}

export type CourseTodayRequest = { kind: "course.today"; today: string };

export interface CourseTodayResponseMap {
  "course.today": CourseToday[];
}
