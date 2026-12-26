import { useContext } from "react";
import { askStrings } from "./ask-strings.js";
import { AskContext } from "./ask-context.js";
import { waitingAsk } from "./ask.js";
import { articleCards } from "../lesson-article/cards.js";
import { useLessonView } from "../lesson-views/context.js";
import { activeLessonView } from "../lesson-views/registry.js";

export function useComposerPlaceholder(fallback: string | undefined): string | undefined {
  const ask = useContext(AskContext);
  const lessonView = useLessonView();
  if (ask === null) return fallback;
  const canvas = activeLessonView(lessonView.prefs, articleCards(ask.messages).length > 0) === "canvas";
  if (!canvas || waitingAsk(ask.messages) === null) return fallback;
  return askStrings.ownPlaceholder;
}
