/** 讲义数据（#414 2/4）：`skills/course/lectures.mjs list --json` 的类型。
 *  原文在 `wiki/courses/<课>/lectures/raw/`，讲义在其上；正文用 `wiki.read` 读。 */

/** 一份上课原文（`lectures/raw/<date>-<会话 id 前 8>.md`）。 */
export interface LectureRaw {
  /** 库内相对路径（交给 `wiki.read`）。 */
  path: string;
  /** 上课日期 `YYYY-MM-DD`。 */
  date: string;
  /** 会话 id；frontmatter 没写为 null。 */
  session: string | null;
  /** 同一天学习记录「完成：」里的课次 id，如 `["D5", "D6"]`。 */
  lessons: string[];
  /** 第一个课次在排期表里的「内容」列；没有为 null。 */
  topic: string | null;
}

/** 一份已整理的讲义（`lectures/<date>-<短名>.md`）。 */
export interface LectureNotes {
  path: string;
  title: string;
  date: string;
  /** 用到的原文文件名列表。 */
  sources: string[];
}

/** 一门课的原文与讲义。 */
export interface CourseLectures {
  slug: string;
  title: string;
  raw: LectureRaw[];
  notes: LectureNotes[];
}

/** 一个科目的全部课程讲义，原文与讲义各按日期倒序。 */
export interface SubjectLectures {
  subject: string;
  courses: CourseLectures[];
}

export type LecturesRequest = { kind: "lectures.list"; subject: string };

export interface LecturesResponseMap {
  "lectures.list": SubjectLectures;
}
