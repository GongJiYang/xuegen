/**
 * The composer buttons a course session shows, as the contract wants them:
 * `run` sends the prompt the pure `lessonActions` picked, and the 「收课 ▾」
 * options do the same for each menu entry.
 */

import { useMemo } from "react";
import type { ComposerProps } from "../../skins/contract.js";
import { closeCount, lessonActions } from "./lesson-actions.js";
import { compactStrings } from "../course-compact/strings.js";
import type { ChatController } from "./useChat.js";

export function useLessonActions(
  activeCourse: string | null,
  controller: ChatController,
  compact: { next: string | null; onWrapUp(): void },
): ComposerProps["lessonActions"] {
  return useMemo(() => {
    const actions = lessonActions(activeCourse, controller.messages, compact.next).map((action) => ({
      label: action.label,
      hint: action.hint,
      run: () => controller.send(action.text),
      options: action.options.map((option) => ({ label: option.label, run: () => controller.send(option.text) })),
    }));
    if (closeCount(controller.messages) >= 2) {
      actions.unshift({ label: compactStrings.wrapUp, hint: compactStrings.wrapUpHint, run: compact.onWrapUp, options: [] });
    }
    return actions;
  }, [activeCourse, controller, compact.next, compact.onWrapUp]);
}
