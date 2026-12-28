import { useMemo, type ReactElement } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import type { ModelErrorKind } from "../../core/chat/model-error.js";
import { retryDisplayOf } from "../../core/chat/retry-state.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import {
  canvasFailureOf,
  truncateQuestion,
} from "../../core/lesson-article/failure-notice.js";
import type { ArticleLayout } from "../../core/lesson-article/layout.js";
import {
  useComposerFailure,
  usePublishComposerFailure,
} from "../../core/lesson-canvas/composer-failure.js";
import { ModelErrorStatus } from "./model-error-status.js";
import { TroubleLine } from "./trouble-line.js";

export function CanvasFailurePublisher({
  messages,
  layout,
}: {
  messages: readonly ChatMessage[];
  layout: ArticleLayout;
}): null {
  const failure = useMemo(() => canvasFailureOf(messages, layout), [messages, layout]);
  usePublishComposerFailure(failure);
  return null;
}

export function CanvasFailureNotice({
  onRetry,
  onRetract,
  disabled,
}: {
  onRetry?: (() => void) | undefined;
  onRetract?: (() => void) | undefined;
  disabled?: boolean | undefined;
}): ReactElement | null {
  const info = useComposerFailure();
  if (info === null) return null;
  const display = retryDisplayOf(info.failure);
  if (display.kind === "hidden") return null;
  if (display.kind !== "error") {
    return (
      <div className="bear-composer-trouble bear-canvas-notice bear-card bear-card--sm">
        <TroubleLine
          tone="info"
          mark={display.kind === "retrying" ? "spin" : "·"}
          text={display.text}
        />
      </div>
    );
  }
  const raw = info.failure.errorMessage ?? "";
  const question = info.subject.kind === "question" ? info.subject.text : undefined;
  const text = (summary: string, kind: ModelErrorKind): string => {
    if (info.subject.kind === "question") {
      const shown = truncateQuestion(info.subject.text);
      return kind === "generic"
        ? articleStrings.questionFailed(shown)
        : articleStrings.questionFailedWith(shown, summary);
    }
    if (info.subject.kind === "next") {
      return kind === "generic"
        ? articleStrings.nextFailed
        : articleStrings.nextFailedWith(summary);
    }
    return summary;
  };
  return (
    <div className="bear-composer-trouble bear-canvas-notice bear-card bear-card--sm">
      <ModelErrorStatus
        raw={raw}
        hasText={info.failure.markdown.trim() !== ""}
        onRetry={onRetry ?? (() => {})}
        onRetract={onRetract}
        provider={info.failure.provider}
        text={text}
        title={question}
        detailPrefix={info.partial}
        disabled={disabled}
      />
    </div>
  );
}
