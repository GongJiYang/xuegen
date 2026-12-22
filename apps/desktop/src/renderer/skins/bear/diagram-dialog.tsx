import { Dialog as RadixDialog } from "radix-ui";
import { diagramStrings } from "../../core/content/diagram-strings.js";
import { MermaidCanvas } from "./diagram-canvas.js";

export function DiagramDialog({
  code,
  kind,
  onClose,
}: {
  code: string;
  kind: string | null;
  onClose(): void;
}) {
  return (
    <RadixDialog.Root open onOpenChange={(next) => !next && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="bear-dlg-overlay" />
        <RadixDialog.Content
          className="bear-dlg bear-dgm-dlg"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <figure className="bear-dgm bear-card bear-card--flush">
            <header>
              <RadixDialog.Title asChild>
                <b>{diagramStrings.title}</b>
              </RadixDialog.Title>
              {kind !== null && <span>{diagramStrings.kind(kind)}</span>}
              <span className="bear-ri-grow" />
              <button type="button" className="bear-btn bear-btn-ghost" onClick={onClose}>
                {diagramStrings.close}
              </button>
            </header>
            <div className="bear-dgm-body">
              <MermaidCanvas code={code} large />
            </div>
          </figure>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
