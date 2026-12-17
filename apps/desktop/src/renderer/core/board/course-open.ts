/**
 * 开课 / 接着上 / 回课程标签（#492）：课次与日期只认 `course.today`。
 *
 * 从 `useCourseSessions` 分出来的一小段：它只把「哪一节」拼进提示词与开课卡，
 * 开/切会话仍由调用方给的两个动作做。
 */

import { useCallback } from "react";
import type { CourseSummary } from "@shared/data-protocol.js";
import type { ResumePoint } from "../today.js";
import { resumePrompt, studyPrompt } from "../today.js";
import { courseIntro } from "./course-intro.js";
import { nextLessonOf, todayLessonOf, type CourseTodayMap } from "./course-today.js";
import type { CoursesResource } from "./use-courses.js";

export interface CourseOpenerInput {
  openCourse(slug: string, fallbackText: string, card: ReturnType<typeof courseIntro>): void;
  switchOnly(slug: string, retryText: string | null, card: ReturnType<typeof courseIntro> | null): void;
  courses: CoursesResource;
  resume: ResumePoint | null;
  courseToday: CourseTodayMap | null;
}

export interface CourseOpeners {
  handleStudy(course: CourseSummary): void;
  handleResume(): void;
  openCourseTab(slug: string): void;
}

export function useCourseOpeners(input: CourseOpenerInput): CourseOpeners {
  const { openCourse, switchOnly, courses, resume, courseToday } = input;

  const handleStudy = useCallback(
    (course: CourseSummary) => {
      const next = todayLessonOf(courseToday, course.slug) ?? nextLessonOf(courseToday, course.slug);
      openCourse(course.slug, studyPrompt(course, next), courseIntro(course, next));
    },
    [openCourse, courseToday],
  );

  const handleResume = useCallback(() => {
    if (resume === null) return;
    const next = todayLessonOf(courseToday, resume.course.slug) ?? nextLessonOf(courseToday, resume.course.slug);
    openCourse(resume.course.slug, resumePrompt(resume, next), courseIntro(resume.course, next));
  }, [openCourse, resume, courseToday]);

  const openCourseTab = useCallback(
    (slug: string) => {
      const course =
        courses.state.status === "ready" ? courses.state.value.find((item) => item.slug === slug) : undefined;
      if (course === undefined) {
        switchOnly(slug, null, null);
        return;
      }
      const next = todayLessonOf(courseToday, slug) ?? nextLessonOf(courseToday, slug);
      openCourse(slug, studyPrompt(course, next), courseIntro(course, next));
    },
    [courses.state, openCourse, switchOnly, courseToday],
  );

  return { handleStudy, handleResume, openCourseTab };
}
