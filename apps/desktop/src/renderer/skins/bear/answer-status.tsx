import { useContext, useState } from "react";
import type { JSX } from "react";
import { copyText } from "../../core/chat/clipboard.js";
import {
  modelErrorActions,
  modelErrorKind,
  translateModelError,
  type ModelErrorAction,
} from "../../core/chat/model-error.js";
import { useSourceName } from "../../core/keys/use-source-name.js";
import { strings } from "../../core/strings.js";
import { ComposerModelContext } from "./composer-model.js";
import { ShellNavContext } from "./tiles-context.js";

export interface AnswerStatusProps {
  raw: string;
  hasText: boolean;
  onRetry(): void;
  onRetract?: (() => void) | undefined;
  provider?: string | undefined;
}

export function AnswerStatus({
  raw,
  hasText,
  onRetry,
  onRetract,
  provider,
}: AnswerStatusProps): JSX.Element {
  const nav = useContext(ShellNavContext);
  const model = useContext(ComposerModelContext);
  const source = useSourceName(provider);
  const kind = modelErrorKind(raw);
  const { summary, detail } = translateModelError(raw, source);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  if (kind === "aborted") {
    return (
      <div
        className="bear-answer-status"
        data-kind="stopped"
        data-has-text={hasText ? "" : undefined}
        role="status"
      >
        <p className="bear-answer-status-row">
          <span className="bear-answer-status-mark" aria-hidden="true">
            ■
          </span>
          <span>{summary}</span>
          <span className="bear-answer-status-sep bear-answer-status-act" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className="bear-link bear-link--md bear-answer-status-link bear-answer-status-act"
            title={strings.chat.retryTitle}
            onClick={onRetry}
          >
            {strings.chat.answerAgain}
          </button>
          {onRetract && (
            <>
              <span className="bear-answer-status-sep bear-answer-status-act" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                className="bear-link bear-link--md bear-answer-status-link bear-answer-status-act"
                title={strings.chat.retractTitle}
                onClick={onRetract}
              >
                {strings.chat.retract}
              </button>
            </>
          )}
          <span className="bear-answer-status-sep bear-answer-status-act" aria-hidden="true">
            ·
          </span>
          <span className="bear-answer-status-act">{strings.chat.askOn}</span>
        </p>
      </div>
    );
  }

  const actions = modelErrorActions(kind).filter((action) => {
    if (action === "keys") return nav?.openKeys !== undefined;
    if (action === "model") return model !== null;
    return true;
  });
  const labelOf = (action: ModelErrorAction): string => {
    if (action === "keys") return strings.chat.fixKeys;
    if (action === "model") return strings.chat.changeModel;
    return strings.chat.retry;
  };
  const run = (action: ModelErrorAction): void => {
    if (action === "keys") nav?.openKeys?.(provider);
    else if (action === "model") model?.requestMenu();
    else onRetry();
  };
  const onCopy = (): void => {
    if (!detail) return;
    void copyText(detail, () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div
      className="bear-answer-status"
      data-kind="error"
      data-has-text={hasText ? "" : undefined}
      role="alert"
    >
      <p className="bear-answer-status-row">
        <span className="bear-answer-status-msg">
          <span className="bear-answer-status-mark" aria-hidden="true">
            !
          </span>
          <span>{summary}</span>
        </span>
        <span className="bear-answer-status-actions bear-answer-status-act">
          {actions.map((action) => (
            <button
              key={action}
              type="button"
              className="bear-link bear-link--md bear-answer-status-link"
              title={action === "retry" ? strings.chat.retryTitle : undefined}
              onClick={() => run(action)}
            >
              {labelOf(action)}
            </button>
          ))}
          {detail && (
            <button
              type="button"
              className="bear-link bear-link--md bear-link--soft bear-answer-status-link"
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
            >
              {strings.chat.errorDetail} <span aria-hidden="true">{open ? "▾" : "▸"}</span>
            </button>
          )}
        </span>
      </p>
      {open && detail && (
        <div className="bear-answer-status-detail">
          <pre>{detail}</pre>
          <button
            type="button"
            className="bear-link bear-link--md bear-answer-status-link"
            onClick={onCopy}
          >
            {copied ? strings.chat.copied : strings.chat.copyError}
          </button>
        </div>
      )}
    </div>
  );
}
