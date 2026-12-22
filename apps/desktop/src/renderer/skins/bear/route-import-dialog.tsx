import { useState, type ReactElement } from "react";
import { Dialog as RadixDialog } from "radix-ui";
import { pathForFile } from "../../core/client.js";
import { routeImportStrings as s } from "../../core/route-import/strings.js";
import type { RouteImport } from "../../core/route-import/use-route-import.js";
import { RouteReview } from "./route-review.js";

function fileIcon(name: string): string {
  const at = name.lastIndexOf(".");
  if (at < 0) return "TXT";
  const ext = name.slice(at + 1).slice(0, 4).toUpperCase();
  return ext === "" ? "TXT" : ext;
}

function FileLine({ name }: { name: string }): ReactElement {
  return (
    <div className="bear-ri-file bear-card bear-card--fill">
      <i className="bear-ri-ic">{fileIcon(name)}</i>
      <b>{name}</b>
    </div>
  );
}

function PickBody({ api }: { api: RouteImport }): ReactElement {
  const [over, setOver] = useState(false);
  const [paste, setPaste] = useState("");
  const error = api.phase.step === "pick" ? api.phase.error : null;

  return (
    <>
      <div
        className="bear-ri-drop"
        data-over={over ? "" : undefined}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const file = event.dataTransfer.files[0];
          if (file === undefined) return;
          const path = pathForFile(file);
          if (path === null) return;
          api.pick({ path, name: file.name });
        }}
      >
        <b>{s.dropHere}</b>
        <span>{s.dropHint}</span>
      </div>
      <textarea
        className="bear-textarea bear-ri-paste"
        aria-label={s.pasteLabel}
        placeholder={s.pasteLabel}
        rows={4}
        value={paste}
        onChange={(event) => setPaste(event.target.value)}
      />
      <div className="bear-ri-pasterow">
        <button
          type="button"
          className="bear-btn bear-btn-primary bear-btn--md"
          disabled={paste.trim() === ""}
          onClick={() => api.pick({ text: paste })}
        >
          {s.pasteLabel}
        </button>
      </div>
      {error !== null && (
        <p className="bear-ri-error" role="status">
          {error}
        </p>
      )}
    </>
  );
}

function Body({ api }: { api: RouteImport }): ReactElement | null {
  const phase = api.phase;
  if (phase.step === "pick") return <PickBody api={api} />;
  if (phase.step === "reading") {
    return (
      <>
        <FileLine name={phase.name} />
        <p className="bear-ri-prog" role="status">
          {s.reading}
          <i />
        </p>
      </>
    );
  }
  if (phase.step === "failed") {
    return (
      <>
        <FileLine name={phase.name} />
        <p className="bear-ri-error" role="status">
          {phase.message}
        </p>
      </>
    );
  }
  return null;
}

export function RouteImportDialog({
  api,
  onClose,
  onAskControl,
}: {
  api: RouteImport;
  onClose: () => void;
  onAskControl: ((text: string) => void) | null;
}): ReactElement {
  const phase = api.phase;
  const ask = api.askText();
  const reviewing = phase.step === "review";

  return (
    <RadixDialog.Root open onOpenChange={(next) => !next && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="bear-dlg-overlay" />
        <RadixDialog.Content
          className="bear-dlg bear-ri"
          data-step={phase.step}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <div className="bear-ri-head">
            <RadixDialog.Title className="bear-dlg-title">
              {reviewing ? phase.view.title : s.importTitle}
            </RadixDialog.Title>
            {reviewing && <span className="bear-ri-sub">{phase.view.sub}</span>}
            <span className="bear-ri-grow" />
            <button type="button" className="bear-btn bear-btn--md bear-btn-ghost" onClick={onClose}>
              {s.close}
            </button>
          </div>
          <Body api={api} />
          {api.phase.step === "review" ? (
            <RouteReview api={api} view={api.phase.view} onClose={onClose} />
          ) : (
            <div className="bear-ri-foot">
              {phase.step !== "failed" && <span className="bear-ri-note">{s.readingFoot}</span>}
              <span className="bear-ri-grow" />
              {phase.step === "failed" && (
                <button type="button" className="bear-btn bear-btn--md bear-btn-secondary" onClick={api.reset}>
                  {s.changeFile}
                </button>
              )}
              {onAskControl !== null && ask !== null && (
                <button
                  type="button"
                  className="bear-btn bear-btn--md bear-btn-ghost"
                  onClick={() => {
                    onAskControl(ask);
                    onClose();
                  }}
                >
                  {s.askInChat}
                </button>
              )}
              {phase.step === "reading" && (
                <button type="button" className="bear-btn bear-btn--md bear-btn-ghost" onClick={api.reset}>
                  {s.cancel}
                </button>
              )}
            </div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
