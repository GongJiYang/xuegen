import { useContext, type ReactElement } from "react";
import type { NoticeButton } from "../contract.js";
import { ComposerNoticeContext } from "./bear-notices.js";
import { ComposerModelContext } from "./composer-model.js";
import { ShellNavContext } from "./tiles-context.js";
import { TroubleLine } from "./trouble-line.js";

export function ComposerTrouble(): ReactElement | null {
  const item = useContext(ComposerNoticeContext);
  const nav = useContext(ShellNavContext);
  const model = useContext(ComposerModelContext);
  if (item === null) return null;
  const { notice, index, onDismissNotice } = item;
  const run = (button: NoticeButton): void => {
    if (button.kind === "keys") nav?.openKeys?.();
    else if (button.kind === "model") model?.requestMenu();
    else if (button.kind === "dismiss") onDismissNotice(index);
  };
  const actions = (notice.buttons ?? []).map((button) =>
    button.primary === true ? (
      <button key={button.kind} type="button" className="bear-btn bear-btn-primary" onClick={() => run(button)}>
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
    <div className="bear-composer-trouble bear-card bear-card--sm">
      <TroubleLine
        key={`${notice.text}-${notice.subtext ?? ""}-${notice.detail ?? ""}`}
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
