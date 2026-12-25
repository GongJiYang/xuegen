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
import { lessonByIdOf, openLessonOf, type CourseTodayMap } from "./course-today.js";
import type { CoursesResource } from "./use-courses.js";
import type { CourseOpenLesson } from "./course-opening.js";

export interface CourseOpenerInput {
  openCourse(slug: string, fallbackText: string, card: ReturnType<typeof courseIntro>, lesson: CourseOpenLesson): void;
  switchOnly(slug: string, retryText: string | null, card: ReturnType<typeof courseIntro> | null): void;
  courses: CoursesResource;
  resume: ResumePoint | null;
  courseToday: CourseTodayMap | null;
}

export interface CourseOpeners {
  handleStudy(course: CourseSummary, lessonId?: string): void;
  handleResume(): void;
  openCourseTab(slug: string): void;
}

export function useCourseOpeners(input: CourseOpenerInput): CourseOpeners {
  const { openCourse, switchOnly, courses, resume, courseToday } = input;

  const handleStudy = useCallback(
    (course: CourseSummary, lessonId?: string) => {
      const next =
        lessonId === undefined
          ? openLessonOf(courseToday, course.slug)
          : (lessonByIdOf(courseToday, course.slug, lessonId) ?? {
              id: lessonId,
              date: "",
              plannedDate: "",
              kind: "new" as const,
              content: "",
              material: "",
              doneWhen: "",
              done: false,
            });
      openCourse(course.slug, studyPrompt(course, next), courseIntro(course, next), {
        named: lessonId ?? null,
        record: lessonId ?? next?.id ?? null,
      });
    },
    [openCourse, courseToday],
  );

  const handleResume = useCallback(() => {
    if (resume === null) return;
    const next = openLessonOf(courseToday, resume.course.slug);
    openCourse(resume.course.slug, resumePrompt(resume, next), courseIntro(resume.course, next), {
      named: null,
      record: next?.id ?? null,
    });
  }, [openCourse, resume, courseToday]);

  const openCourseTab = useCallback(
    (slug: string) => {
      const course =
        courses.state.status === "ready" ? courses.state.value.find((item) => item.slug === slug) : undefined;
      if (course === undefined) {
        switchOnly(slug, null, null);
        return;
      }
      const next = openLessonOf(courseToday, slug);
      openCourse(slug, studyPrompt(course, next), courseIntro(course, next), {
        named: null,
        record: next?.id ?? null,
      });
    },
    [courses.state, openCourse, switchOnly, courseToday],
  );

  return { handleStudy, handleResume, openCourseTab };
}
