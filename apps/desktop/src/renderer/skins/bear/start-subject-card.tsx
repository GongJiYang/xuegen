import { useState, type FormEvent, type ReactElement } from "react";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import { boardStrings } from "../../core/board/strings.js";

export function StartSubjectCard({
  createSubject,
}: {
  createSubject: CreateSubjectApi | null;
}): ReactElement {
  const copy = boardStrings.startSubject;
  const [draft, setDraft] = useState("");
  const [empty, setEmpty] = useState(false);
  const [failed, setFailed] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const title = draft.trim();
    if (title === "") {
      setEmpty(true);
      setFailed(false);
      return;
    }
    if (createSubject === null || createSubject.busy) return;
    setEmpty(false);
    setFailed(false);
    createSubject.clearError();
    const ok = await createSubject.create(title);
    if (!ok) setFailed(true);
  };
  const error = empty
    ? copy.empty
    : failed
      ? copy.failed(createSubject?.error ?? copy.unknown)
      : null;
  return (
    <div className="bear-card bear-start">
      <h3 className="bear-start-title">{copy.title}</h3>
      <p className="bear-start-body">{copy.body}</p>
      <form className="bear-start-form" onSubmit={(event) => void submit(event)}>
        <input
          className="bear-input bear-start-input"
          placeholder={copy.placeholder}
          aria-label="科目名"
          value={draft}
          readOnly={createSubject?.busy ?? false}
          onChange={(event) => {
            setDraft(event.target.value);
            setEmpty(false);
            setFailed(false);
            createSubject?.clearError();
          }}
        />
        <button type="submit" className="bear-btn bear-btn-primary" disabled={createSubject?.busy ?? false}>
          {copy.submit}
        </button>
      </form>
      {error !== null && (
        <p className="bear-start-error" role="status">
          {error}
        </p>
      )}
    </div>
  );
}
