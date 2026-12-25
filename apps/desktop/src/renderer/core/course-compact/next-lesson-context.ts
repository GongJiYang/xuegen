import { createContext } from "react";

export interface NextLesson {
  id: string;
  date: string;
}

export const NextLessonContext = createContext<NextLesson | null | undefined>(undefined);
