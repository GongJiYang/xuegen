import type { ReactElement } from "react";
import { Dialog as RadixDialog } from "radix-ui";
import { pyramidStrings } from "../../core/pyramid/strings.js";
import { usePyramid } from "../../core/pyramid/use-pyramid.js";
import { PyramidChart } from "./pyramid-chart.js";

export function PyramidDialog({
  subject,
  onClose,
}: {
  subject: { id: string; title: string };
  onClose: () => void;
}): ReactElement {
  const resource = usePyramid(subject.id, subject.title);
  const tree = resource.state.status === "ready" ? resource.state.value : null;
  return (
    <RadixDialog.Root open onOpenChange={(next) => !next && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="bear-dlg-overlay" />
        <RadixDialog.Content
          className="bear-dlg bear-pyr-dlg"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <div className="bear-pyr-dlg-head">
            <RadixDialog.Title className="bear-dlg-title">
              {pyramidStrings.title}
            </RadixDialog.Title>
            {tree !== null && <span className="bear-pyr-dlg-sub">{tree.summary}</span>}
            <button type="button" className="bear-pyr-dlg-close" onClick={onClose}>
              {pyramidStrings.close}
            </button>
          </div>
          {tree !== null && <PyramidChart tree={tree} scrollToNow />}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
