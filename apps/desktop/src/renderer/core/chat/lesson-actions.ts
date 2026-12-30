/**
 * The buttons a course session shows beside the composer (总结 · 制卡 · 收课).
 *
 * Each text is the same prompt the matching `/` command sends, carrying its
 * action marker so the transcript folds it into a one-line label; `hint` says
 * what the click changes, and `options` is the 「收课 ▾」 menu (empty for the
 * other buttons). Pure: the active course slug is an argument, and the list is
 * empty outside a course or before 学根 has answered anything in the session
 * (nothing to sum up yet). After a 收课 answer the buttons switch to
 * 「撤销这次收课 · 制卡」 — the checks just went down, so the undo is offered
 * while it still applies. When there is a next lesson, a 「接着学 Dn →」 button
 * comes first so the learner can keep going without leaving the session.
 */

import type { ChatMessage } from "@shared/protocol.js";
import { strings } from "../strings.js";
import { compactStrings } from "../course-compact/strings.js";
import { splitActionMarker, withActionMarker } from "./action-marker.js";
import { endStrings } from "./end-strings.js";
import { hasAnswer } from "./has-answer.js";
import { wrapUpOf } from "./wrap-up.js";
import { isCanvasCardsSession } from "./cards-session.js";

export interface LessonAction {
  label: string;
  hint: string;
  text: string;
  /** The ▾ menu entries; empty means the button runs its own text directly. */
  options: { label: string; text: string }[];
  end?: true;
  onEndCard?: true;
  ahead?: { slug: string; id: string };
}

/** Count the user 收课 turns that 学根 has answered (the closes a session actually saw). */
export function closeCount(messages: readonly ChatMessage[], busy = false): number {
  let count = 0;
  for (const [index, message] of messages.entries()) {
    if (message.role !== "user") continue;
    const action = splitActionMarker(message.markdown).action;
    if (action !== "close" && action !== "close-finish") continue;
    if (wrapUpOf(messages, index, busy).phase === "done") count += 1;
  }
  return count;
}

export function aheadText(id: string): string {
  return withActionMarker(compactStrings.aheadPrompt(id), "ahead");
}

export function aheadAction(id: string, slug = ""): LessonAction {
  return {
    label: compactStrings.ahead(id),
    hint: compactStrings.aheadHint,
    text: aheadText(id),
    options: [],
    onEndCard: true,
    ahead: { slug, id },
  };
}

/** The buttons a course session shows beside the composer (none outside a course). */
export function lessonActions(
  activeCourse: string | null,
  messages: readonly ChatMessage[],
  next: string | null = null,
  busy = false,
  lessonDone = false,
  earlierDay = false,
): LessonAction[] {
  if (isCanvasCardsSession(messages)) return [];
  if (!activeCourse) return [];
  if (!hasAnswer(messages)) return [];

  const cards: LessonAction = {
    label: strings.lesson.cards,
    hint: strings.lesson.cardsHint,
    text: withActionMarker(strings.cards.draftPrompt, "cards"),
    options: [],
  };

  const closeIndex = messages.findLastIndex((message) => {
    if (message.role !== "user") return false;
    const action = splitActionMarker(message.markdown).action;
    return action === "close" || action === "close-finish";
  });
  const closeAction =
    closeIndex === -1 ? null : splitActionMarker(messages[closeIndex]?.markdown ?? "").action;
  const wrap = closeIndex === -1 ? null : wrapUpOf(messages, closeIndex, busy);
  const closed = wrap !== null && wrap.end === messages.length - 1;
  if (closed && wrap !== null && closeAction !== null) {
    const ahead: LessonAction[] = next === null || wrap.phase !== "done" ? [] : [aheadAction(next, activeCourse)];
    return [
      ...ahead,
      ...(earlierDay ? [] : [{
        label: closeAction === "close-finish" ? endStrings.undo : strings.lesson.undoClose,
        hint: strings.lesson.undoCloseHint,
        text: withActionMarker(strings.lesson.undoClosePrompt, "undo-close"),
        options: [],
        onEndCard: true as const,
      }]),
      ...(wrap.phase === "waiting" ? [] : [cards]),
    ];
  }

  if (lessonDone) return [];
  const closeText = withActionMarker(strings.commands.endTodayPrompt, "close");
  return [
    {
      label: endStrings.end,
      hint: endStrings.endHint,
      text: "",
      options: [
        { label: endStrings.onlySummary, text: withActionMarker(strings.commands.summarizePrompt, "summary") },
        { label: endStrings.onlyCards, text: withActionMarker(strings.cards.draftPrompt, "cards") },
        { label: strings.lesson.closePlain, text: closeText },
        {
          label: strings.lesson.closeNoWiki,
          text: withActionMarker(strings.commands.endTodayPrompt + strings.lesson.closeNoWikiSuffix, "close"),
        },
        { label: strings.lesson.closeNoRecord, text: withActionMarker(strings.lesson.noRecordPrompt, "close-skip") },
      ],
      end: true,
    },
  ];
}
