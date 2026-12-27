/**
 * Bear composer.
 *
 * One rounded card with a hairline border, in two rows: the auto-growing field
 * (1–8 lines) owns the whole first row, and the buttons sit on the second — a
 * ＋ button that opens the `/` menu, the course chips and a model chip, and a
 * round send button (↑) that turns into ■ stop while 学根 answers with nothing
 * typed. Answering a 「检查理解」 question shows a strip at the top of the card.
 */

import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ComposerProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { isUnknownCommand } from "../../core/commands/commands.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { waitingAsk } from "../../core/chat/ask.js";
import { SlashMenu } from "./slash-menu.js";
import { CompactDialog } from "./compact-dialog.js";
import { useBackToLatest } from "./back-to-latest.js";
import { ComposerBar } from "./composer-bar.js";
import { ComposerFold, ComposerNoteRow, useComposerFold } from "./composer-fold.js";
import { useComposerPlaceholder } from "../../core/chat/use-composer-placeholder.js";
import { useComposerNote } from "../../core/lesson-canvas/composer-note.js";
import { visibleLessonActions } from "./composer-note.js";
import { useViewMode } from "../../core/canvas/view-mode.js";

/** Ignore a second send click this soon after the first (double-click guard). */
const SEND_DEBOUNCE_MS = 600;
/** The field grows with its content up to this many lines, then scrolls. */
const MAX_LINES = 8;

export function Composer({
  streaming,
  disabled,
  onSend,
  onStop, onRetract,
  restoreDraft,
  onRestoreDraftTaken,
  commandsOpen,
  commandGroups,
  commands,
  selectedCommand,
  onSelectCommand,
  onRunCommand,
  onCloseCommands,
  onInput,
  focusRequest,
  lessonActions, lessonError, compactDialog, placeholder: hint,
}: ComposerProps) {
  const [value, setValue] = useState("");
  // 「回到最新」 hangs on this composer's top edge; the Thread owns its state.
  const backToLatest = useBackToLatest();
  const composerNote = useComposerNote();
  const viewOnly = useViewMode("lesson");
  const askScope = useContext(AskContext);
  // Set when the user submits a `/xxx` the menu does not know: nothing is sent,
  // and the card shows 「没有这个命令」.
  const [unknownCommand, setUnknownCommand] = useState(false);
  // Timestamp of the last send; a click within the debounce window is ignored.
  const lastSendAt = useRef(0);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const foldEnabled = composerNote !== null;
  const waiting = askScope !== null && waitingAsk(askScope.messages) !== null;
  const forced = waiting || commandsOpen || Boolean(lessonError) || unknownCommand;
  const resetKey = askScope?.sessionId ?? askScope?.messages[0]?.id ?? null;
  const hasText = value.trim().length > 0;
  const { rootRef, expanded, expand, fold, rememberSelection, clearSelection } = useComposerFold({
    enabled: foldEnabled,
    resetKey,
    hasText,
    forced,
    waiting,
    fieldRef,
  });

  // Focus the field whenever core asks (「我来回答」 on an 「检查理解」 box). The
  // counter changes on every request, so a repeat request still focuses.
  useEffect(() => {
    if (focusRequest > 0) expand();
  }, [focusRequest, expand]);

  // Grow with the content, up to MAX_LINES; beyond that the field scrolls. The
  // card keeps the flag for anything that wants to know the field wrapped; the
  // buttons always sit on their own row below the text.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = "auto";
    const line = parseFloat(getComputedStyle(field).lineHeight) || 22;
    const lines = Math.max(1, Math.round(field.scrollHeight / line));
    field.style.height = `${Math.min(field.scrollHeight, line * MAX_LINES)}px`;
    field.closest(".bear-ccard")?.toggleAttribute("data-multiline", lines > 1);
  }, [value, expanded]);

  const shownActions = visibleLessonActions(lessonActions, composerNote?.endCard === true);

  const write = useCallback((next: string): void => {
    setValue(next);
    onInput(next);
  }, [onInput]);

  const submit = useCallback(() => {
    const text = value.trim();
    if (!text) return;
    // An unknown slash command is never sent to the model as ordinary prose.
    if (isUnknownCommand(text, commands)) {
      setUnknownCommand(true);
      return;
    }
    setUnknownCommand(false);
    const now = Date.now();
    if (now - lastSendAt.current < SEND_DEBOUNCE_MS) return;
    lastSendAt.current = now;
    onSend(text);
    write("");
    clearSelection();
    fold(true);
  }, [onSend, value, write, commands, fold, clearSelection]);

  // A leading `/` is what opens the command menu; an existing draft is kept.
  const openCommands = (): void => {
    if (value === "") write("/");
    fieldRef.current?.focus();
  };

  function runCommand(command: (typeof commands)[number]): void {
    if (command.command.startsWith("/skill:")) {
      write(`${command.command} `);
      return;
    }
    write("");
    onRunCommand(command);
  }

  /**
   * Put words that came back to the learner in front of the field's draft.
   *
   * A withdrawn queued message has already left the conversation, so dropping
   * it would lose it: when the field has text it goes in front of the draft.
   * The caret goes to the end of `back` once React has committed it.
   */
  const restore = useCallback(
    (back: string): void => {
      const next = hasText ? `${back}\n${value}` : back;
      if (!expanded) expand();
      clearSelection();
      write(next);
      requestAnimationFrame(() => {
        const field = fieldRef.current;
        if (!field) return;
        field.focus();
        field.setSelectionRange(back.length, back.length);
      });
    },
    [clearSelection, expanded, expand, hasText, value, write],
  );

  /** Stop (■) or take back (Esc) the answer; put withdrawn queued messages back into the field. */
  function stopAndRestore(how: () => string | null = onStop): void {
    const back = how();
    if (!back) return;
    restore(back);
  }

  const restoredRef = useRef<string | null>(null);
  useEffect(() => {
    if (restoreDraft === null) {
      restoredRef.current = null;
      return;
    }
    if (restoredRef.current === restoreDraft) return;
    restoredRef.current = restoreDraft;
    restore(restoreDraft);
    onRestoreDraftTaken();
  }, [restoreDraft, restore, onRestoreDraftTaken]);

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    // An IME is still composing (Chinese/Japanese input): the Enter picks a
    // candidate and Escape cancels it, so neither belongs to the composer.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (commandsOpen) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        onSelectCommand(commands.length ? (selectedCommand + 1) % commands.length : 0);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        onSelectCommand(commands.length ? (selectedCommand - 1 + commands.length) % commands.length : 0);
        return;
      }
      if (event.key === "Enter" && commands[selectedCommand]) {
        event.preventDefault();
        runCommand(commands[selectedCommand]!);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseCommands();
        return;
      }
    }
    if (event.key === "Escape" && streaming) {
      event.preventDefault();
      stopAndRestore(onRetract);
      if (foldEnabled && !hasText) fold();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      // With content, Enter queues a follow-up send — never a stop.
      if (hasText) submit();
    }
  }

  const placeholder = useComposerPlaceholder(hint ?? (disabled ? strings.input.placeholderDisabled : strings.input.placeholderShort));

  const folded = foldEnabled && !expanded;
  if (folded && viewOnly && !streaming) {
    return compactDialog != null ? <CompactDialog view={compactDialog} /> : null;
  }

  return (
    <div className="bear-composer" data-folded={folded ? "" : undefined} ref={rootRef}>
      {folded ? (
        <ComposerFold streaming={streaming} onExpand={expand} onStop={() => stopAndRestore()} />
      ) : (
        <>
          {backToLatest !== null && !backToLatest.atBottom && (
            <button type="button" className="bear-back" onClick={backToLatest.scrollToBottom}>
              {strings.chat.backToLatest}
            </button>
          )}
          {commandsOpen && (
            <SlashMenu
              groups={commandGroups}
              commands={commands}
              selected={selectedCommand}
              onSelect={onSelectCommand}
              onRun={runCommand}
            />
          )}
          {(unknownCommand || lessonError) && (
            <div className="bear-cslash-hint" role="alert">
              {unknownCommand ? strings.commands.unknown : lessonError}
            </div>
          )}
          <div className="bear-ccard">
        {composerNote !== null && (
          <ComposerNoteRow note={composerNote} waiting={waiting} hasText={hasText} onFold={() => fold()} />
        )}
        <textarea
          ref={fieldRef}
          className="bear-cinput"
          rows={1}
          value={value}
          disabled={disabled}
          onChange={(event) => {
            setUnknownCommand(false);
            write(event.target.value);
          }}
          onKeyDown={onKeyDown}
          onSelect={rememberSelection}
          onKeyUp={rememberSelection}
          onClick={rememberSelection}
          placeholder={placeholder}
          aria-label={strings.input.placeholder}
        />
        <ComposerBar
          disabled={disabled}
          streaming={streaming}
          hasText={hasText}
          shownActions={shownActions}
          onOpenCommands={openCommands}
          onSend={submit}
          onStop={() => stopAndRestore()}
        />
          </div>
          {streaming && composerNote === null && <p className="bear-cstatus">{strings.input.queueHint}</p>}
        </>
      )}
      {compactDialog != null && <CompactDialog view={compactDialog} />}
    </div>
  );
}
