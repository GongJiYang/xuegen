/**
 * The composer buttons a course session shows, as the contract wants them:
 * `run` sends the prompt the pure `lessonActions` picked, and the 「收课 ▾」
 * options do the same for each menu entry.
 */

import { useMemo, useRef, useState } from "react";
import type { ComposerProps } from "../../skins/contract.js";
import { closeCount, lessonActions } from "./lesson-actions.js";
import { compactStrings } from "../course-compact/strings.js";
import { withActionMarker } from "./action-marker.js";
import { endStrings } from "./end-strings.js";
import { clockTime, rememberEnd } from "./end-results.js";
import { now, todayKey } from "../today.js";
import { isOldSession } from "../board/session-freshness.js";
import * as client from "../client.js";
import type { ChatController } from "./useChat.js";

export interface LessonActionsView {
  actions: ComposerProps["lessonActions"];
  error: string | null;
}

export function useLessonActions(
  activeCourse: string | null,
  controller: ChatController,
  compact: {
    next: string | null;
    onWrapUp(): void;
    title?: string | null;
    lesson: string | null;
    lessonDone?: boolean;
  },
): LessonActionsView {
  const [error, setError] = useState<string | null>(null);
  const ending = useRef(false);

  const actions = useMemo(() => {
    const end = (): void => {
      if (activeCourse === null || ending.current) return;
      ending.current = true;
      setError(null);
      const lesson = compact.lesson;
      void client
        .data({ kind: "course.end", slug: activeCourse, today: todayKey(), ...(lesson === null ? {} : { lesson }) })
        .then((result) => {
          if (!result.ok) {
            setError(endStrings.endFailed(result.error));
            return;
          }
          rememberEnd(result.data.heading, result.data, clockTime(now()));
          controller.send(
            withActionMarker(endStrings.prompt(result.data.lesson.id, result.data.heading), "close-finish", {
              slug: activeCourse,
              title: compact.title ?? activeCourse,
            }),
          );
        })
        .finally(() => {
          ending.current = false;
        });
    };

    const list = lessonActions(activeCourse, controller.messages, compact.next, controller.streaming, compact.lessonDone === true, isOldSession(controller.sessionFile, todayKey(), now().getTimezoneOffset())).map((action) => ({
      label: action.label,
      hint: action.hint,
      run: action.end === true ? end : () => controller.send(action.text),
      options: action.options.map((option) => ({ label: option.label, run: () => controller.send(option.text) })),
      ...(action.onEndCard === true ? { onEndCard: true as const } : {}),
      ...(action.ahead === undefined ? {} : { ahead: action.ahead }),
    }));
    if (closeCount(controller.messages, controller.streaming) >= 2) {
      list.unshift({ label: compactStrings.wrapUp, hint: compactStrings.wrapUpHint, run: compact.onWrapUp, options: [] });
    }
    return list;
  }, [activeCourse, controller, compact.next, compact.onWrapUp, compact.title, compact.lesson, compact.lessonDone]);

  return { actions, error };
}
