import { useContext, useEffect, useRef, type ReactElement } from "react";
import { ComposerNoticeContext } from "./bear-notices.js";
import { CompactDialog } from "./compact-dialog.js";
import type { CompactDialogView } from "../../core/course-compact/use-compact-preview.js";
import { useComposerFailure } from "../../core/lesson-canvas/composer-failure.js";
import { ComposerModelContext } from "./composer-model.js";
import { ComposerNoticeCard } from "./composer-trouble.js";
import { CanvasFailureNotice } from "./composer-failure.js";

export function useComposerNotice(
  enabled: boolean,
  folded: boolean,
  onExpand: () => void,
  onRetry?: (() => void) | undefined,
  onRetract?: (() => void) | undefined,
  disabled = false,
): ReactElement | null {
  const inline = useContext(ComposerNoticeContext);
  const failure = useComposerFailure();
  const model = useContext(ComposerModelContext);
  const request = model?.menuRequest ?? 0;
  const seen = useRef(request);
  useEffect(() => {
    if (!enabled) {
      seen.current = request;
      return;
    }
    if (request > seen.current && folded) onExpand();
    seen.current = request;
  }, [enabled, folded, onExpand, request]);
  if (inline !== null) {
    return (
      <ComposerNoticeCard
        item={inline}
        className={enabled ? "bear-canvas-notice" : undefined}
      />
    );
  }
  if (!enabled || failure === null) return null;
  return <CanvasFailureNotice onRetry={onRetry} onRetract={onRetract} disabled={disabled} />;
}

export function ComposerFoldedNotice({
  notice,
  dialog,
}: {
  notice: ReactElement | null;
  dialog?: CompactDialogView | null | undefined;
}): ReactElement | null {
  if (notice === null) return dialog != null ? <CompactDialog view={dialog} /> : null;
  return (
    <>
      <div className="bear-composer" data-folded="">
        {notice}
      </div>
      {dialog != null && <CompactDialog view={dialog} />}
    </>
  );
}
