import { useState, type ReactElement } from "react";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import { navStrings } from "../../core/nav/strings.js";
import { boardStrings } from "../../core/board/strings.js";

export function SidebarSubjectInput({
  createSubject,
  onDone,
}: {
  createSubject: CreateSubjectApi | null;
  onDone(): void;
}): ReactElement {
  const [draft, setDraft] = useState("");
  const [failed, setFailed] = useState(false);
  const submit = async (): Promise<void> => {
    if (createSubject === null || createSubject.busy) return;
    const title = draft.trim();
    if (title === "") return;
    setFailed(false);
    createSubject.clearError();
    const ok = await createSubject.create(title);
    if (ok) {
      onDone();
      return;
    }
    setFailed(true);
  };
  const reason = failed ? (createSubject?.error ?? boardStrings.startSubject.unknown) : null;
  return (
    <div className="bear-side-subject-input">
      <input
        className="bear-input bear-input--sm bear-side-folder-input"
        placeholder={navStrings.folderNamePlaceholder}
        aria-label={navStrings.folderNamePlaceholder}
        value={draft}
        autoFocus
        readOnly={createSubject?.busy ?? false}
        onChange={(event) => {
          setDraft(event.target.value);
          setFailed(false);
          createSubject?.clearError();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void submit();
          }
          if (event.key === "Escape") {
            setFailed(false);
            createSubject?.clearError();
            onDone();
          }
        }}
        onBlur={() => {
          if (draft.trim() === "") {
            setFailed(false);
            createSubject?.clearError();
            onDone();
          }
        }}
      />
      {reason !== null && (
        <p className="bear-side-folder-error" role="alert">
          {boardStrings.startSubject.failed(reason)}
        </p>
      )}
    </div>
  );
}
