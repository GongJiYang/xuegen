// Bear 总控 「书房」 行的两个就地小操作：改读法（自己读 / 代读 / 跟课读）和设目标日期。

import { useState, type KeyboardEvent } from "react";
import { RadioGroup } from "radix-ui";
import type { ControlPanelProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { changeModePrompt, setTargetPrompt } from "../../core/board/control-prompts.js";

type ModeChoice = "self" | "proxy" | "course";

/** 改读法（reading-redesign-1203 ①）：就地展开三选一，点「好」才写书页。 */
export function ModeMenu({
  book,
  mode,
  onAsk,
  onSetMode,
}: {
  book: { slug: string; short: string };
  mode: ModeChoice;
  onAsk: ControlPanelProps["onAsk"];
  onSetMode: ControlPanelProps["onSetMode"];
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<ModeChoice>(mode);
  const s = shelfReadingStrings;
  if (!open) {
    return (
      <button type="button" className="bear-cp-link" onClick={() => setOpen(true)}>
        {strings.panel.bookMode}
      </button>
    );
  }
  return (
    <span
      className="bear-cp-mode"
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <RadioGroup.Root
        className="bear-cp-mode-list"
        value={choice}
        onValueChange={(value) => setChoice(value as ModeChoice)}
        aria-label={s.modeTitle}
      >
        {(["self", "proxy", "course"] as const).map((key) => (
          <RadioGroup.Item key={key} value={key} className="bear-draft-choice">
            <span className="bear-draft-dot" aria-hidden="true" />
            <span className="bear-draft-choice-text">
              <b>{s.modes[key]}</b>
              <small>{s.modeHints[key]}</small>
            </span>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
      <span className="bear-cp-mode-acts">
        <button
          type="button"
          className="bear-btn-primary"
          onClick={() => {
            setOpen(false);
            if (choice !== mode) onSetMode?.(book.slug, choice);
          }}
        >
          {s.ok}
        </button>
        <button type="button" className="bear-cp-link" onClick={() => setOpen(false)}>
          {s.cancel}
        </button>
        <button
          type="button"
          className="bear-cp-link"
          onClick={() => {
            setOpen(false);
            onAsk(changeModePrompt(book, "pace"));
          }}
        >
          {s.repace}
        </button>
      </span>
    </span>
  );
}

/** 设目标日期: a small date field under the book row. Only sends to 总控 once the date is valid. */
export function TargetEditor({
  book,
  target,
  onAsk,
}: {
  book: { slug: string; short: string };
  target: string | null;
  onAsk: ControlPanelProps["onAsk"];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(target ?? "");
  const [error, setError] = useState<string | null>(null);
  if (!open) {
    return (
      <button type="button" className="bear-cp-link" onClick={() => setOpen(true)}>
        {target === null ? strings.panel.bookTarget : strings.panel.bookTargetChange}
      </button>
    );
  }
  const submit = (): void => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft) || Number.isNaN(Date.parse(draft))) {
      setError(strings.panel.targetInvalid);
      return;
    }
    setError(null);
    setOpen(false);
    onAsk(setTargetPrompt(book, draft));
  };
  return (
    <span className="bear-cp-target">
      <input
        className="bear-cp-input"
        placeholder="2027-01-15"
        value={draft}
        aria-label={strings.panel.targetLabel(book.short)}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === "Enter") submit();
          if (event.key === "Escape") setOpen(false);
        }}
      />
      <button type="button" className="bear-cp-link" onClick={submit}>
        {strings.panel.targetSave}
      </button>
      {target !== null && (
        <button
          type="button"
          className="bear-cp-link"
          onClick={() => {
            setOpen(false);
            onAsk(setTargetPrompt(book, null));
          }}
        >
          {strings.panel.targetClear}
        </button>
      )}
      {error !== null && (
        <span role="alert" className="bear-cp-meta is-warn">
          {error}
        </span>
      )}
    </span>
  );
}
