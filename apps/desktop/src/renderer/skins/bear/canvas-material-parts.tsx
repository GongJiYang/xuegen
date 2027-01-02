import { useRef, type JSX } from "react";
import {
  Content as DropdownMenuContent,
  Item as DropdownMenuItem,
  Portal as DropdownMenuPortal,
  Root as DropdownMenu,
  Trigger as DropdownMenuTrigger,
} from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
import { canvasStrings } from "../../core/canvas/strings.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";

export function CanvasMaterialEmpty({
  onFromComputer,
  onFromShelf,
  onPasteUrl,
}: {
  onFromComputer: () => void;
  onFromShelf: () => void;
  onPasteUrl: () => void;
}): JSX.Element {
  const teachOn = useCanvasPlugin("teach");
  return (
    <div className="bear-canvas-empty">
      <div className="bear-canvas-empty-box">
        <h3 className="bear-canvas-empty-title">
          {teachOn ? canvasStrings.emptyTitle : canvasStrings.emptyPlainTitle}
        </h3>
        <p className="bear-canvas-empty-line">
          {teachOn ? canvasStrings.emptyLine : canvasStrings.emptyPlainLine}
        </p>
        <div className="bear-canvas-empty-actions">
          <button type="button" className="bear-btn bear-btn-secondary" onClick={onFromComputer}>
            {canvasStrings.fromComputer}
          </button>
          <button type="button" className="bear-btn bear-btn-secondary" onClick={onFromShelf}>
            {canvasStrings.fromShelf}
          </button>
          <button type="button" className="bear-btn bear-btn-secondary" onClick={onPasteUrl}>
            {canvasStrings.pasteUrl}
          </button>
        </div>
        <p className="bear-canvas-empty-hint">
          {teachOn ? canvasStrings.emptyDoubleClick : canvasStrings.boxSelectEmptyHint}
        </p>
      </div>
    </div>
  );
}

export function CanvasMaterialMenu({
  onFromComputer,
  onFromShelf,
  onPasteUrl,
}: {
  onFromComputer: () => void;
  onFromShelf: () => void;
  onPasteUrl: () => void;
}): JSX.Element {
  const openedDialogRef = useRef(false);
  const pick = (action: () => void): void => {
    openedDialogRef.current = true;
    action();
  };
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className="bear-float-btn">{canvasStrings.addMaterialMenu}</DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          className="bear-menu"
          align="end"
          sideOffset={6}
          onCloseAutoFocus={(event) => {
            if (!openedDialogRef.current) return;
            openedDialogRef.current = false;
            event.preventDefault();
          }}
        >
          <DropdownMenuItem onSelect={() => pick(onFromComputer)}>{canvasStrings.fromComputer}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => pick(onFromShelf)}>{canvasStrings.fromShelf}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => pick(onPasteUrl)}>{canvasStrings.pasteUrl}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  );
}

export function MaterialPlaceholderCard({
  title,
  status,
  error,
  onDismiss,
}: {
  title: string;
  status: "loading" | "error";
  error?: string | undefined;
  onDismiss: () => void;
}): JSX.Element {
  return (
    <section className="bear-node bear-mat-placeholder" data-kind="material" data-placeholder="">
      <header className="bear-node-head">
        <span className="bear-node-dot" aria-hidden="true" />
        <span>{canvasStrings.materialLabel}</span>
      </header>
      <div className="bear-mat">
        <h3 className="bear-mat-title">{title}</h3>
        {status === "loading" ? (
          <p className="bear-mat-meta bear-mat-loading">
            <span className="bear-spin" aria-hidden="true" />
            {canvasStrings.materialLoading}
          </p>
        ) : (
          <>
            <p className="bear-mat-error" role="status">
              {error ?? ""}
            </p>
            <div className="bear-mat-foot">
              <button type="button" className="bear-btn bear-btn-ghost" onClick={onDismiss}>
                {canvasStrings.materialDismiss}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
