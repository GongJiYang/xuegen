import { useContext } from "react";
import type { JSX } from "react";
import {
  modelErrorActions,
  modelErrorKind,
  translateModelError,
  type ModelErrorAction,
  type ModelErrorKind,
} from "../../core/chat/model-error.js";
import { useSourceName } from "../../core/keys/use-source-name.js";
import { strings } from "../../core/strings.js";
import { ComposerModelContext } from "./composer-model.js";
import { ShellNavContext } from "./tiles-context.js";
import { TroubleLine } from "./trouble-line.js";

export interface ModelErrorStatusProps {
  raw: string;
  hasText: boolean;
  onRetry(): void;
  onRetract?: (() => void) | undefined;
  provider?: string | undefined;
  text?: ((summary: string, kind: ModelErrorKind) => string) | undefined;
  title?: string | undefined;
  detailPrefix?: string | null | undefined;
  className?: string | undefined;
  actionsClassName?: string | undefined;
  linkClassName?: string | undefined;
  dataKind?: string | undefined;
  dataHasText?: boolean | undefined;
  disabled?: boolean | undefined;
}

export function ModelErrorStatus({
  raw,
  hasText,
  onRetry,
  onRetract,
  provider,
  text,
  title,
  detailPrefix,
  className = "bear-answer-status",
  actionsClassName = "bear-answer-status-actions bear-answer-status-act",
  linkClassName = "bear-answer-status-link",
  dataKind = "error",
  dataHasText,
  disabled = false,
}: ModelErrorStatusProps): JSX.Element {
  const nav = useContext(ShellNavContext);
  const model = useContext(ComposerModelContext);
  const source = useSourceName(provider);
  const kind = modelErrorKind(raw);
  const { summary, detail } = translateModelError(raw, source);

  if (kind === "aborted") {
    return (
      <div
        className={className}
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
            disabled={disabled}
            onClick={() => {
              if (!disabled) onRetry();
            }}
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
    if (action === "keys") nav?.openKeys?.(provider === undefined ? { kind: "models" } : { kind: "source", id: provider });
    else if (action === "model") model?.requestMenu();
    else if (!disabled) onRetry();
  };
  const prefix = detailPrefix?.trim() ?? "";
  const fullDetail = prefix === "" ? detail : detail === null ? prefix : `${prefix}\n\n${detail}`;

  return (
    <TroubleLine
      tone="error"
      mark="!"
      text={text === undefined ? summary : text(summary, kind)}
      title={title}
      detail={fullDetail}
      className={className}
      dataKind={dataKind}
      dataHasText={dataHasText ?? hasText}
      actionsClassName={actionsClassName}
      linkClassName={linkClassName}
      actions={actions.map((action) => (
        <button
          key={action}
          type="button"
          className={`bear-link bear-link--md ${linkClassName}`}
          title={action === "retry" ? strings.chat.retryTitle : undefined}
          disabled={action === "retry" && disabled}
          onClick={() => run(action)}
        >
          {labelOf(action)}
        </button>
      ))}
    />
  );
}
