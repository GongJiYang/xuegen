// Bear 总控 「书房」 行的就地小操作：改读法（自己读 / 代读 / 跟课读）。

import { useState } from "react";
import { RadioGroup } from "radix-ui";
import type { ControlPanelProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { changePacePrompt } from "../../core/board/control-prompts.js";

type ModeChoice = "self" | "proxy" | "course";

/**
 * 改读法（reading-redesign-1203 ①）：就地展开三选一，点「好」才写书页。
 * 书房页（shelf-1206 ①）的触发按钮换成读法标签本身，由调用方给文字与类名。
 */
export function ModeMenu({
  book,
  mode,
  onAsk,
  onSetMode,
  triggerLabel,
  triggerClass,
}: {
  book: { slug: string; short: string };
  mode: ModeChoice;
  onAsk: ControlPanelProps["onAsk"];
  onSetMode: ControlPanelProps["onSetMode"];
  triggerLabel?: string;
  triggerClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<ModeChoice>(mode);
  const s = shelfReadingStrings;
  if (!open) {
    return (
      <button type="button" className={triggerClass ?? "bear-link bear-link--md"} onClick={() => setOpen(true)}>
        {triggerLabel ?? strings.panel.bookMode}
      </button>
    );
  }
  return (
    <span
      className="bear-cp-mode bear-card bear-card--sm"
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
          <RadioGroup.Item key={key} value={key} className="bear-draft-choice bear-card bear-card--sm bear-card--pick">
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
          className="bear-btn bear-btn-primary"
          onClick={() => {
            setOpen(false);
            if (choice !== mode) onSetMode?.(book.slug, choice);
          }}
        >
          {s.ok}
        </button>
        <button type="button" className="bear-link bear-link--md" onClick={() => setOpen(false)}>
          {s.cancel}
        </button>
        <button
          type="button"
          className="bear-link bear-link--md"
          onClick={() => {
            setOpen(false);
            onAsk(changePacePrompt(book));
          }}
        >
          {s.repace}
        </button>
      </span>
    </span>
  );
}
