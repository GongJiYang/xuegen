import { useState, type ReactElement } from "react";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import { navStrings } from "../../core/nav/strings.js";
import { boardStrings } from "../../core/board/strings.js";
import { IconBookOpen } from "./side-icons.js";
import { SidebarNameInput } from "./sidebar-name-input.js";

export function SidebarSubjectInput({
  createSubject,
  onDone,
  onPlaced,
}: {
  createSubject: CreateSubjectApi | null;
  onDone(): void;
  onPlaced?: ((id: string) => void) | undefined;
}): ReactElement {
  const [draft, setDraft] = useState("");
  const [failed, setFailed] = useState(false);
  const submit = async (): Promise<void> => {
    if (createSubject === null || createSubject.busy) return;
    const title = draft.trim();
    if (title === "") return;
    setFailed(false);
    createSubject.clearError();
    if (createSubject.createIn !== undefined) {
      const result = await createSubject.createIn(title, onPlaced);
      if (result !== null) {
        onDone();
        return;
      }
      setFailed(true);
      return;
    }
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
      <div className="bear-side-row bear-side-subject-row" data-type="book">
        <span className="bear-side-row-icon" aria-hidden="true">
          <IconBookOpen size={16} />
        </span>
        <SidebarNameInput
          value={draft}
          label={navStrings.subjectPlaceholder}
          placeholder={navStrings.subjectPlaceholder}
          readOnly={createSubject?.busy ?? false}
          blurMode="cancel-empty"
          onChange={(value) => {
            setDraft(value);
            setFailed(false);
            createSubject?.clearError();
          }}
          onCommit={() => {
            if (draft.trim() === "" || createSubject === null || createSubject.busy) return false;
            void submit();
            return false;
          }}
          onCancel={() => {
            setFailed(false);
            createSubject?.clearError();
            onDone();
          }}
        />
      </div>
      {reason !== null && (
        <p className="bear-side-folder-error" role="alert">
          {boardStrings.startSubject.failed(reason)}
        </p>
      )}
    </div>
  );
}
