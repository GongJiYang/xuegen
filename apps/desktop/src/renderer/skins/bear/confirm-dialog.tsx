import { useEffect, useRef, type ReactElement } from "react";
import {
  Action as AlertAction,
  Cancel as AlertCancel,
  Content as AlertContent,
  Description as AlertDescription,
  Overlay as AlertOverlay,
  Portal as AlertPortal,
  Root as AlertRoot,
  Title as AlertTitle,
} from "@animate-ui/react/primitives/radix-ui/alert-dialog";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean | undefined;
  onConfirm(): void;
  onCancel(): void;
}): ReactElement {
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const previousRef = useRef<HTMLElement | null>(null);
  const confirmedRef = useRef(false);
  useEffect(() => {
    if (!open) {
      confirmedRef.current = false;
      return;
    }
    previousRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, [open]);
  return (
    <AlertRoot
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        if (confirmedRef.current) {
          confirmedRef.current = false;
          return;
        }
        onCancel();
      }}
    >
      <AlertPortal>
        <AlertOverlay
          className="bear-dlg-overlay"
          transition={{ duration: 0 }}
          exitTransition={{ duration: 0 }}
        />
        <AlertContent
          className="bear-dlg bear-confirm"
          transition={{ duration: 0 }}
          exitTransition={{ duration: 0 }}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancelRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const previous = previousRef.current;
            if (previous !== null && previous.isConnected) previous.focus();
          }}
        >
          <AlertTitle className="bear-dlg-title">{title}</AlertTitle>
          <AlertDescription className="bear-hist-note bear-confirm-note">{description}</AlertDescription>
          <div className="bear-sr-actions">
            <AlertCancel asChild>
              <button ref={cancelRef} type="button" className="bear-btn bear-btn-ghost" autoFocus>
                {cancelLabel}
              </button>
            </AlertCancel>
            <AlertAction asChild>
              <button
                type="button"
                className="bear-btn bear-btn-primary"
                disabled={busy}
                onClick={() => {
                  confirmedRef.current = true;
                  onConfirm();
                }}
              >
                {confirmLabel}
              </button>
            </AlertAction>
          </div>
        </AlertContent>
      </AlertPortal>
    </AlertRoot>
  );
}
