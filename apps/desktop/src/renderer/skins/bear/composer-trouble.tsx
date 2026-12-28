import { useContext, useRef, useState, type ReactElement } from "react";
import type { NoticeButton } from "../contract.js";
import * as client from "../../core/client.js";
import { ComposerNoticeContext, type ComposerNotice } from "./bear-notices.js";
import { ComposerModelContext } from "./composer-model.js";
import { ShellNavContext } from "./tiles-context.js";
import { TroubleLine } from "./trouble-line.js";

function noticeKeyOf(notice: ComposerNotice["notice"]): string {
  return `${notice.text}-${notice.subtext ?? ""}-${notice.detail ?? ""}`;
}

export function ComposerNoticeCard({
  item,
  className,
}: {
  item: ComposerNotice;
  className?: string | undefined;
}): ReactElement | null {
  return (
    <ComposerTroubleNotice
      key={noticeKeyOf(item.notice)}
      item={item}
      className={className}
    />
  );
}

export function ComposerTrouble(): ReactElement | null {
  const item = useContext(ComposerNoticeContext);
  if (item === null) return null;
  return <ComposerNoticeCard item={item} />;
}

function ComposerTroubleNotice({
  item,
  className,
}: {
  item: ComposerNotice;
  className?: string | undefined;
}): ReactElement | null {
  const nav = useContext(ShellNavContext);
  const model = useContext(ComposerModelContext);
  const [restarting, setRestarting] = useState(false);
  const restartLock = useRef(false);
  const { notice, index, onDismissNotice } = item;
  const restart = async (): Promise<void> => {
    if (restartLock.current) return;
    restartLock.current = true;
    setRestarting(true);
    try {
      const result = await client.data({ kind: "agent.restart" });
      if (!result.ok || !result.data.started) {
        restartLock.current = false;
        setRestarting(false);
      }
    } catch (error) {
      console.error("[composer] 重新启动请求失败:", error);
      restartLock.current = false;
      setRestarting(false);
    }
  };
  const run = (button: NoticeButton): void => {
    if (button.kind === "keys") nav?.openKeys?.({ kind: "models" });
    else if (button.kind === "model") model?.requestMenu();
    else if (button.kind === "dismiss") onDismissNotice(index);
    else if (button.kind === "restart") void restart();
  };
  const actions = (notice.buttons ?? []).map((button) =>
    button.primary === true ? (
      <button
        key={button.kind}
        type="button"
        className="bear-btn bear-btn-primary"
        disabled={button.kind === "restart" && restarting}
        onClick={() => run(button)}
      >
        {button.label}
      </button>
    ) : (
      <button
        key={button.kind}
        type="button"
        className={`bear-link bear-link--md bear-trouble-link${button.kind === "dismiss" ? " bear-link--soft" : ""}`}
        onClick={() => run(button)}
      >
        {button.label}
      </button>
    ),
  );
  return (
    <div className={`bear-composer-trouble bear-card bear-card--sm${className === undefined ? "" : ` ${className}`}`}>
      <TroubleLine
        key={noticeKeyOf(notice)}
        tone={notice.tone}
        mark={notice.busy === true ? "spin" : notice.tone === "error" ? "!" : "·"}
        text={notice.text}
        subtext={notice.subtext}
        detail={notice.detail ?? null}
        actions={actions.length > 0 ? <>{actions}</> : undefined}
      />
    </div>
  );
}
