import { useState, type ReactElement } from "react";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import { navStrings } from "../../core/nav/strings.js";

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
  const reason = failed ? (createSubject?.error ?? "不知道原因") : null;
  return (
    <div className="bear-side-subject-input">
      <input
        className="bear-input bear-input--sm bear-side-folder-input"
        placeholder={navStrings.folderNamePlaceholder}
        aria-label={navStrings.folderNamePlaceholder}
        value={draft}
        autoFocus
        disabled={createSubject?.busy ?? false}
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
      />
      {reason !== null && (
        <p className="bear-side-folder-error" role="alert">
          没建成：{reason}
        </p>
      )}
    </div>
  );
}
