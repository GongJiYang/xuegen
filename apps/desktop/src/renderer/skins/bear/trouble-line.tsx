import { useState, type ReactNode } from "react";
import { copyText } from "../../core/chat/clipboard.js";
import { strings } from "../../core/strings.js";

export interface TroubleLineProps {
  tone: "error" | "info";
  mark: "!" | "·" | "spin";
  text: string;
  title?: string | undefined;
  subtext?: string | undefined;
  detail?: string | null | undefined;
  actions?: ReactNode;
  className?: string | undefined;
  actionsClassName?: string | undefined;
  linkClassName?: string | undefined;
  dataKind?: string | undefined;
  dataHasText?: boolean | undefined;
}

export function TroubleLine({
  tone,
  mark,
  text,
  title,
  subtext,
  detail,
  actions,
  className,
  actionsClassName,
  linkClassName,
  dataKind,
  dataHasText,
}: TroubleLineProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = `bear-link bear-link--md ${linkClassName ?? "bear-trouble-link"}`;
  const hasDetail = detail !== null && detail !== undefined && detail !== "";
  const onCopy = (): void => {
    if (!hasDetail) return;
    void copyText(detail, () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div
      className={`bear-trouble${className === undefined ? "" : ` ${className}`}`}
      data-tone={tone}
      data-kind={dataKind}
      data-has-text={dataHasText === true ? "" : undefined}
      role={tone === "error" ? "alert" : "status"}
    >
      <p className="bear-trouble-row">
        <span className="bear-trouble-msg">
          <span className="bear-trouble-mark" aria-hidden="true">
            {mark === "spin" ? <span className="bear-spin" /> : mark}
          </span>
          <span title={title}>
            {text}
            {subtext !== undefined && <span className="bear-trouble-why">{subtext}</span>}
          </span>
        </span>
        {(actions !== undefined || hasDetail) && (
          <span className={`bear-trouble-actions${actionsClassName === undefined ? "" : ` ${actionsClassName}`}`}>
            {actions}
            {hasDetail && (
              <button
                type="button"
                className={`${link} bear-link--soft`}
                aria-expanded={open}
                onClick={() => setOpen((value) => !value)}
              >
                {strings.chat.errorDetail} <span aria-hidden="true">{open ? "▾" : "▸"}</span>
              </button>
            )}
          </span>
        )}
      </p>
      {open && hasDetail && (
        <div className="bear-trouble-detail">
          <pre>{detail}</pre>
          <button type="button" className={link} onClick={onCopy}>
            {copied ? strings.chat.copied : strings.chat.copyError}
          </button>
        </div>
      )}
    </div>
  );
}
