import { createContext, useContext } from "react";

export const CourseSlugContext = createContext<string | null>(null);

export function useCourseSlug(): string | null {
  return useContext(CourseSlugContext);
}
