import type { ReactElement } from "react";
import type { ComposerProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { composerStrings } from "../../core/chat/composer-strings.js";
import { LessonChips } from "./composer-lessons.js";
import { ModelChip } from "./composer-model.js";
import { SendIcon, StopIcon } from "./composer-icons.js";

export function ComposerBar({
  disabled,
  streaming,
  hasText,
  shownActions,
  onOpenCommands,
  onSend,
  onStop,
}: {
  disabled: boolean;
  streaming: boolean;
  hasText: boolean;
  shownActions: ComposerProps["lessonActions"];
  onOpenCommands: () => void;
  onSend: () => void;
  onStop: () => void;
}): ReactElement {
  const showStop = streaming && !hasText;
  const sendDisabled = disabled || !hasText;
  return (
    <div className="bear-cbar">
      <button
        type="button"
        className="bear-cplus bear-btn bear-btn-icon bear-btn--md"
        aria-label={composerStrings.commands}
        title="/"
        disabled={disabled}
        onClick={onOpenCommands}
      >
        ＋
      </button>
      {shownActions.length > 0 && <LessonChips actions={shownActions} streaming={streaming} />}
      <span className="bear-cbar-sp" aria-hidden="true" />
      <ModelChip />
      {showStop ? (
        <button
          type="button"
          className="bear-csend is-stop bear-btn bear-btn-icon bear-btn-primary bear-btn--md"
          aria-label={strings.input.stop}
          title={strings.input.stopTitle}
          onClick={onStop}
        >
          <StopIcon />
        </button>
      ) : (
        <button
          type="button"
          className="bear-csend bear-btn bear-btn-icon bear-btn-primary bear-btn--md"
          aria-label={strings.input.send}
          disabled={sendDisabled}
          onClick={onSend}
        >
          <SendIcon />
        </button>
      )}
    </div>
  );
}
