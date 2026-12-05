/**
 * Bear composer.
 *
 * One rounded bar with a hairline border: a ＋ button that opens the `/` menu,
 * an auto-growing field (1–8 lines) in the body font, the course chips and a
 * model chip, and a round send button (↑) that turns into ■ stop while 学根
 * answers with nothing typed. Answering a 「检查理解」 question shows a strip at
 * the top of the card. Behaviour matches Chicago's: Enter sends,
 * Shift+Enter wraps, Escape stops a running answer (with the field's text left
 * untouched), the `/` menu takes over arrows/Enter/Escape while open, a `/skill:`
 * command inserts into the field, and an unknown `/xxx` is never sent to the
 * model. A stop puts withdrawn queued messages back into an empty field, and so does a
 * confirmed session switch with the words it withdrew from the old queue.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  Root as DropdownMenu,
  Content as DropdownMenuContent,
  Item as DropdownMenuItem,
  Portal as DropdownMenuPortal,
  Trigger as DropdownMenuTrigger,
} from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
import type { ComposerProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { composerStrings } from "../../core/chat/composer-strings.js";
import { isUnknownCommand } from "../../core/commands/commands.js";
import { SlashMenu } from "./slash-menu.js";
import { ModelChip } from "./composer-model.js";
import { useBackToLatest } from "./back-to-latest.js";

/** Ignore a second send click this soon after the first (double-click guard). */
const SEND_DEBOUNCE_MS = 600;
/** The field grows with its content up to this many lines, then scrolls. */
const MAX_LINES = 8;

function SendIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        d="M8 13V3M3.5 7.5 8 3l4.5 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" />
    </svg>
  );
}

export function Composer({
  streaming,
  disabled,
  onSend,
  onStop,
  carriedDraft,
  onCarriedDraftTaken,
  style,
  onStyle,
  commandsOpen,
  commandGroups,
  commands,
  selectedCommand,
  onSelectCommand,
  onRunCommand,
  onCloseCommands,
  onInput,
  answering,
  onCancelAnswer,
  focusRequest,
  lessonActions,
}: ComposerProps) {
  const [value, setValue] = useState("");
  // 「回到最新」 hangs on this composer's top edge; the Thread owns its state.
  const backToLatest = useBackToLatest();
  // The lesson-button hint currently hovered (the line under the buttons shows it).
  const [lessonHint, setLessonHint] = useState<string | null>(null);
  // Set when the user submits a `/xxx` the menu does not know: nothing is sent,
  // and the card shows 「没有这个命令」.
  const [unknownCommand, setUnknownCommand] = useState(false);
  // Timestamp of the last send; a click within the debounce window is ignored.
  const lastSendAt = useRef(0);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);

  // Focus the field whenever core asks (「我来回答」 on an 「检查理解」 box). The
  // counter changes on every request, so a repeat request still focuses.
  useEffect(() => {
    if (focusRequest > 0) fieldRef.current?.focus();
  }, [focusRequest]);

  // Nothing on screen changes the style any more, so a lesson style left over
  // from an older session must not stay applied.
  useEffect(() => {
    if (style !== "default") onStyle("default");
  }, [style, onStyle]);

  // Grow with the content, up to MAX_LINES; beyond that the field scrolls. The
  // card aligns its row to the middle for a single line and to the bottom once
  // the field wraps, so the buttons sit beside the text instead of below it.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = "auto";
    const line = parseFloat(getComputedStyle(field).lineHeight) || 22;
    const lines = Math.max(1, Math.round(field.scrollHeight / line));
    field.style.height = `${Math.min(field.scrollHeight, line * MAX_LINES)}px`;
    field.closest(".bear-ccard")?.toggleAttribute("data-multiline", lines > 1);
  }, [value]);

  const hasText = value.trim().length > 0;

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
  }, [onSend, value, write, commands]);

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
      write(next);
      requestAnimationFrame(() => {
        const field = fieldRef.current;
        if (!field) return;
        field.focus();
        field.setSelectionRange(back.length, back.length);
      });
    },
    [hasText, value, write],
  );

  /** Stop the answer and put withdrawn queued messages back into the field. */
  function stopAndRestore(): void {
    const back = onStop();
    if (!back) return;
    restore(back);
  }

  // A confirmed session switch withdrew the old session's queued words (its
  // answer in half stays behind): the new session's field takes them once, in
  // front of whatever draft it has, and core is told it may forget them.
  const carriedTakenRef = useRef<string | null>(null);
  useEffect(() => {
    if (carriedDraft === null) {
      carriedTakenRef.current = null;
      return;
    }
    if (carriedTakenRef.current === carriedDraft) return;
    carriedTakenRef.current = carriedDraft;
    restore(carriedDraft);
    onCarriedDraftTaken();
  }, [carriedDraft, restore, onCarriedDraftTaken]);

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
    // Escape stops a running answer whether or not the field has text, so a
    // draft never blocks a stop; a `/` menu still gets its own Escape first.
    if (event.key === "Escape" && streaming) {
      event.preventDefault();
      stopAndRestore();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      // With content, Enter queues a follow-up send — never a stop.
      if (hasText) submit();
    }
  }

  // The button is 停止 only when there is nothing to send; typing turns it back
  // into 发送, which queues the text as a follow-up while the answer streams.
  const showStop = streaming && !hasText;
  const sendDisabled = disabled || !hasText;
  const placeholder = disabled
    ? strings.input.placeholderDisabled
    : answering !== null
      ? strings.input.answerPlaceholder
      : strings.input.placeholderShort;

  return (
    <div className="bear-composer">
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
      {unknownCommand && (
        <div className="bear-cslash-hint" role="alert">
          {strings.commands.unknown}
        </div>
      )}
      <div className="bear-ccard">
        {answering !== null && (
          <div className="bear-answering" role="status">
            <span>{strings.content.answering(answering)}</span>
            {onCancelAnswer && (
              <button type="button" className="bear-answering-cancel" onClick={onCancelAnswer}>
                {strings.input.cancelAnswer}
              </button>
            )}
          </div>
        )}
        <div className="bear-crow">
          <button
            type="button"
            className="bear-cplus"
            aria-label={composerStrings.commands}
            title="/"
            disabled={disabled}
            onClick={openCommands}
          >
            ＋
          </button>
          <textarea
            ref={fieldRef}
            className="bear-cinput"
            rows={1}
            value={value}
            disabled={disabled}
            title={strings.input.enterHint}
            onChange={(event) => {
              setUnknownCommand(false);
              write(event.target.value);
            }}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            aria-label={strings.input.placeholder}
          />
          {lessonActions.length > 0 && (
            <span className="bear-clessons">
              {lessonActions.map((action) => {
                const hover = {
                  title: action.hint,
                  onMouseEnter: () => setLessonHint(action.hint),
                  onMouseLeave: () => setLessonHint((current) => (current === action.hint ? null : current)),
                };
                return action.options.length > 0 ? (
                  <DropdownMenu key={action.label} modal={false}>
                    <DropdownMenuTrigger className="bear-clesson" disabled={streaming} {...hover}>
                      {action.label} ▾
                    </DropdownMenuTrigger>
                    <DropdownMenuPortal>
                      <DropdownMenuContent className="bear-menu" align="start" sideOffset={4}>
                        {action.options.map((option) => (
                          <DropdownMenuItem key={option.label} onSelect={option.run}>
                            {option.label}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenuPortal>
                  </DropdownMenu>
                ) : (
                  <button
                    key={action.label}
                    type="button"
                    className="bear-clesson"
                    disabled={streaming}
                    onClick={action.run}
                    {...hover}
                  >
                    {action.label}
                  </button>
                );
              })}
            </span>
          )}
          <ModelChip />
          {showStop ? (
            <button type="button" className="bear-csend is-stop" aria-label={strings.input.stop} onClick={stopAndRestore}>
              <StopIcon />
            </button>
          ) : (
            <button
              type="button"
              className="bear-csend"
              aria-label={strings.input.send}
              disabled={sendDisabled}
              onClick={submit}
            >
              <SendIcon />
            </button>
          )}
        </div>
        {lessonActions.length > 0 && <div className="bear-clesson-hint">{lessonHint ?? ""}</div>}
      </div>
      {streaming && <p className="bear-cstatus">{strings.input.queueHint}</p>}
    </div>
  );
}
