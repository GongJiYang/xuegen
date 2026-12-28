import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { CourseIntroState } from "./course-intro.js";
import { sessionFileChanged } from "../chat/session-change.js";

export interface IntroState extends CourseIntroState {
  sessionFile: string | null;
}

export function useCourseIntro(
  activeCourse: string | null,
  sessionFile: string | null,
): [IntroState | null, Dispatch<SetStateAction<IntroState | null>>] {
  const [intro, setIntro] = useState<IntroState | null>(null);
  const previousActiveCourse = useRef(activeCourse);
  useEffect(() => {
    const previous = previousActiveCourse.current;
    previousActiveCourse.current = activeCourse;
    if (previous !== null && activeCourse === null) {
      void Promise.resolve().then(() => setIntro(null));
    }
  }, [activeCourse]);
  const previousSessionFile = useRef(sessionFile);
  useEffect(() => {
    const previous = previousSessionFile.current;
    previousSessionFile.current = sessionFile;
    if (!sessionFileChanged(previous, sessionFile)) return;
    if (intro === null || intro.sessionFile === null) return;
    if (sessionFile === intro.sessionFile) return;
    void Promise.resolve().then(() => setIntro(null));
  }, [sessionFile, intro]);
  return [intro, setIntro];
}
