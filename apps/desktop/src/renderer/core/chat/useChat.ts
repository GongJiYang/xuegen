/**
 * Renderer-side chat controller.
 *
 * Owns the conversation, the model list, and session status by subscribing to
 * the agent's events through the preload client. All state transitions live in
 * the pure `chat-reducer`; this hook is the imperative shell around it.
 *
 * The controller sits *above* the skins: switching a skin replaces only the
 * presentation and leaves this state untouched, so the conversation survives.
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { AgentToHostMessage, ChatMessage, SessionRole } from "@shared/protocol.js";
import { chatReducer, initialChatState, isThinking, reduceAgentEvent } from "./chat-reducer.js";
import { splitActionMarker } from "./action-marker.js";
import { composeOutgoing } from "./compose-outgoing.js";
import { sameAction } from "./same-action.js";
import { sessionFileChanged } from "./session-change.js";
import { isComposerDisabled, noticesFor } from "./view-models.js";
import { resetScrollMemory } from "./use-scroll-memory.js";
import { threadNotes } from "./context-usage.js";
import { askAnswerText } from "./ask.js";
import { readAskedCardN } from "../lesson-article/asked-card.js";
import { readUserMessage } from "./user-message.js";
import { articleStrings } from "../lesson-article/strings.js";
import { useTrackPendingAsk } from "./pending-asks.js";
import { useAskNotify } from "./use-ask-notify.js";
import type { AskOption } from "../../../shared/ask.js";
import * as client from "../client.js";
import type { ChatController } from "./chat-controller.js";
export type { ChatController } from "./chat-controller.js";

/**
 * @param disabledSkills Skills the user turned off; the agent filters these from
 *   its command list, and the list is re-requested whenever they change.
 */
export function useChat(
  disabledSkills: readonly string[] = [],
): ChatController {
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  // #196: the sidebar dot and the background notification follow the transcript.
  useTrackPendingAsk(state.messages, state.transcriptLoaded ? (state.session?.sessionFile ?? null) : null);
  useAskNotify(state.messages);
  const refreshNoteRef = useRef<string | null>(null);
  const setRefreshNote = useCallback((note: string | null) => {
    refreshNoteRef.current = note;
  }, []);
  // Kept apart from the refresh note, which an effect recomputes on every render.
  const onceNoteRef = useRef<string | null>(null);
  const setOnceNote = useCallback((note: string) => {
    onceNoteRef.current = note;
  }, []);
  const takeNote = (): string | null => {
    const once = onceNoteRef.current;
    onceNoteRef.current = null;
    return once ?? refreshNoteRef.current;
  };
  // A staged preface belongs to the session it was set for, like a once note.
  // The ref mirrors the state so `send` reads it synchronously.
  const [preface, setPrefaceState] = useState<string | null>(null);
  const prefaceRef = useRef<string | null>(null);
  const openedFileRef = useRef<string | null>(null);
  const switchingRef = useRef(false);
  const [retractedDraft, setRetractedDraft] = useState<string | null>(null);
  const setPreface = useCallback((text: string | null, forSession?: string | null) => {
    if (text !== null && forSession !== undefined && forSession !== openedFileRef.current) return;
    prefaceRef.current = text;
    setPrefaceState(text);
  }, []);

  /** Whether the last status snapshot reported a running turn. */
  const streamingRef = useRef(false);
  // Messages sent while an answer runs, still waiting in Pi's queue, oldest first:
  // the user's own words, or null for a command / marked action (it holds a place
  // in the queue but is never handed back). A stop withdraws them (fix18, 11-11).
  const queuedSentRef = useRef<(string | null)[]>([]);

  // Pending `open-session` requests, resolved by the agent's `session-opened`.
  const openRequests = useRef(new Map<string, (sessionFile: string | null) => void>());

  // The transcript the last `history` event carried, written synchronously by the
  // event listener below. `state.messages` only catches up on the next render, so
  // a caller reading it right after `openSession` resolves would still see the
  // session it just left (the agent posts `history` before `session-opened`).
  const openedHistoryRef = useRef<ChatMessage[]>([]);
  const openedHistory = useCallback(() => openedHistoryRef.current, []);

  const disabledSkillsRef = useRef(disabledSkills);
  useEffect(() => {
    disabledSkillsRef.current = disabledSkills;
  }, [disabledSkills]);

  // The session the next session-scoped request targets, kept in a ref so the
  // send callbacks stay identity-stable. It is written from
  // the event listener, not from an effect over `state.session`: a send right
  // after `ready`/`state` must already carry the new id, and an effect could
  // still be holding a snapshot the agent has since replaced. A request whose
  // id no longer matches is dropped by the agent with an error.
  const sessionIdRef = useRef<string | undefined>(undefined);
  const liveStateRef = useRef(initialChatState);
  const disabledRef = useRef(isComposerDisabled(initialChatState));

  /**
   * Withdraw the messages still waiting in Pi's queue and give their words back.
   *
   * The agent drops them from the conversation on abort, so handing them back is
   * what keeps them from being lost. Returns null when nothing was queued (a
   * command / marked action holds a place but is never handed back).
   */
  const withdrawQueued = useCallback((): string | null => {
    const queued = queuedSentRef.current;
    queuedSentRef.current = [];
    if (queued.length === 0) return null;
    const words = queued.filter((text): text is string => text !== null);
    return words.length > 0 ? words.join("\n\n") : null;
  }, []);

  // Stop the answer and hand back only the words still queued; the one being
  // answered keeps its half-saved answer (11-17: 重新回答 replaces handing it back).
  const stop = useCallback((): string | null => {
    client.send({ type: "abort", sessionId: sessionIdRef.current });
    return withdrawQueued();
  }, [withdrawQueued]);

  // Esc / 「撤回这句」: take back the last question and its answer; the agent
  // replies with the words (`retracted`), and queued ones come back right away.
  const retract = useCallback((): string | null => {
    client.send({ type: "retract", sessionId: sessionIdRef.current });
    return withdrawQueued();
  }, [withdrawQueued]);

  const guardSwitch = useCallback((run: () => void): void => run(), []);

  const takeRetractedDraft = useCallback((): void => setRetractedDraft(null), []);

  useEffect(() => {
    const unsubscribe = client.subscribe((event: AgentToHostMessage) => {
      const nextState = reduceAgentEvent(liveStateRef.current, event);
      liveStateRef.current = nextState;
      disabledRef.current = isComposerDisabled(nextState);
      dispatch({ kind: "agent-event", event });
      if (event.type === "retracted") {
        const { action, body } = readUserMessage(event.text);
        setRetractedDraft(action === null ? body : null);
      }
      if (event.type === "state" || event.type === "ready") {
        const streaming = event.state.streaming;
        // Pi takes queued messages in order, so the ones it has started are at the front.
        const queued = queuedSentRef.current;
        const left = streaming ? event.state.queuedFollowUps : 0;
        if (queued.length > left) queuedSentRef.current = queued.slice(queued.length - left);
        streamingRef.current = streaming;
        // Synchronously, so a send in the same turn as this snapshot already
        // targets the session it names (the agent drops a stale id).
        sessionIdRef.current = event.state.sessionId ?? undefined;
        if (event.type === "ready") switchingRef.current = false;
        if (!switchingRef.current) {
          const previousFile = openedFileRef.current;
          openedFileRef.current = event.state.sessionFile;
          if (sessionFileChanged(previousFile, event.state.sessionFile)) {
            prefaceRef.current = null;
            setPrefaceState(null);
            onceNoteRef.current = null;
          }
        }
      }
      if (event.type === "session-opened") {
        switchingRef.current = false;
        openedFileRef.current = event.sessionFile;
        openRequests.current.get(event.requestId)?.(event.sessionFile);
        openRequests.current.delete(event.requestId);
      }
      // Synchronously, for the same reason as `sessionIdRef`: the `openSession`
      // continuation runs before React re-renders, so it must read the switched
      // session's transcript from here, not from `state.messages`.
      if (event.type === "history") openedHistoryRef.current = event.messages;
      // Re-request the model and command lists whenever the agent reports ready
      // or switches sessions. The mount-time request can be dropped when the
      // agent process has not started yet, so `ready` is the reliable trigger.
      if (event.type === "ready" || event.type === "models-changed") {
        client.send({ type: "list-models" });
        client.send({ type: "list-commands", disabledSkills: [...disabledSkillsRef.current] });
      }
    });

    // Ask the agent for its full snapshot: ready/state/models/history. This is
    // required because the agent may have started before this window subscribed.
    client.send({ type: "init" });
    return unsubscribe;
  }, []);

  // Re-request the command list whenever the disabled-skill set changes, so
  // turning a skill off removes its `/skill:<name>` entry without a restart.
  const disabledKey = useMemo(() => [...disabledSkills].sort().join(","), [disabledSkills]);
  useEffect(() => {
    client.send({ type: "list-commands", disabledSkills: [...disabledSkillsRef.current] });
  }, [disabledKey]);

  const send = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed || disabledRef.current) return;
    // The user's own words, not the wire text: `stop` hands this back to the
    // composer, which must not show the style prefix or a refresh note.
    // Text the UI sends for the user (开课 and other marked actions) is not theirs to edit.
    const action = splitActionMarker(trimmed).action;
    const own = action === null ? trimmed : null;
    if (streamingRef.current) queuedSentRef.current = [...queuedSentRef.current, own];
    // A staged preface rides in front of this message, then belongs to no one.
    const pre = prefaceRef.current;
    if (pre !== null) setPreface(null);
    const body = composeOutgoing(trimmed, takeNote(), pre);
    const cardN =
      action === null && trimmed !== articleStrings.nextPrompt ? readAskedCardN() : null;
    client.send({
      type: "prompt",
      text: body,
      sessionId: sessionIdRef.current,
      ...(cardN !== null ? { cardN } : {}),
    });
  }, [setPreface]);

  // A command is not something the user typed into the field, so `stop` never
  // puts it back.
  const sendCommand = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed || disabledRef.current) return;
    if (streamingRef.current) queuedSentRef.current = [...queuedSentRef.current, null];
    const pre = prefaceRef.current;
    if (pre !== null) setPreface(null);
    client.send({
      type: "prompt",
      text: composeOutgoing(trimmed, takeNote(), pre),
      sessionId: sessionIdRef.current,
    });
  }, [setPreface]);

  const sendPreface = useCallback(() => {
    const pre = prefaceRef.current;
    if (pre === null || disabledRef.current) return;
    // Clear first so `send` does not prepend the preface a second time.
    setPreface(null);
    send(pre);
  }, [send, setPreface]);

  const compact = useCallback(() => client.send({ type: "compact", sessionId: sessionIdRef.current }), []);

  // Retry resends the last user message as stored. Defined inside the memo below
  // so it reads the current transcript without its own ref.
  const newSession = useCallback(() => {
    // A once note belongs to the session it was set for, never to the next one.
    onceNoteRef.current = null;
    setPreface(null);
    openedFileRef.current = null;
    switchingRef.current = true;
    dispatch({ kind: "clear-messages" });
    // A fresh session starts at the top of an empty transcript.
    resetScrollMemory();
    client.send({ type: "new-session" });
  }, [setPreface]);
  const openSession = useCallback((sessionFile: string | null, role: SessionRole) => {
    // A once note belongs to the session it was set for, never to the next one.
    onceNoteRef.current = null;
    setPreface(null);
    openedFileRef.current = null;
    switchingRef.current = true;
    dispatch({ kind: "clear-messages" });
    resetScrollMemory();
    const requestId = `open-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise<string | null>((resolvePromise) => {
      openRequests.current.set(requestId, resolvePromise);
      client.send({ type: "open-session", requestId, sessionFile, role });
    });
  }, [setPreface]);
  const continueSession = useCallback(() => {
    // A once note belongs to the session it was set for, never to the next one.
    onceNoteRef.current = null;
    setPreface(null);
    openedFileRef.current = null;
    switchingRef.current = true;
    dispatch({ kind: "clear-messages" });
    resetScrollMemory();
    client.send({ type: "continue-session" });
  }, [setPreface]);
  const setModel = useCallback((provider: string, id: string) => {
    client.send({ type: "set-model", provider, id });
  }, []);
  const setThinkingLevel = useCallback((level: string) => {
    if (level === "low" || level === "medium" || level === "high") {
      client.send({ type: "set-thinking-level", level });
    }
  }, []);
  const dismissNotice = useCallback(() => {
    dispatch({ kind: "dismiss-notice" });
  }, []);

  return useMemo(() => {
    const streaming = state.session?.streaming ?? state.messages.some((message) => message.streaming);
    const lastMessage = state.messages.at(-1);
    const lastUser = [...state.messages].reverse().find((message) => message.role === "user");
    const retry = (): void => {
      if (disabledRef.current) return;
      if (streamingRef.current) return;
      if (!lastUser) return;
      if (prefaceRef.current !== null && sameAction(prefaceRef.current, lastUser.markdown)) {
        setPreface(null);
      }
      const failedLast =
        lastMessage !== undefined && lastMessage.role === "assistant" && lastMessage.errorMessage !== undefined;
      client.send({
        type: "prompt",
        text: lastUser.markdown,
        sessionId: sessionIdRef.current,
        ...(lastUser.askedCardN !== undefined ? { cardN: lastUser.askedCardN } : {}),
        ...(failedLast ? { retryAskId: lastUser.askId ?? lastUser.id } : {}),
      });
    };
    return {
      messages: state.messages,
      openedHistory,
      models: state.models,
      modelsReason: state.modelsReason,
      currentModel: state.session?.model ?? null,
      thinkingLevel: state.session?.thinkingLevel ?? null,
      thinkingLevels: state.session?.thinkingLevels ?? [],
      agentStatus: state.agentStatus,
      streaming,
      thinking: isThinking(state.messages),
      disabled: isComposerDisabled(state),
      notices: noticesFor(state),
      commands: state.commands,
      contextUsage: state.contextUsage,
      compacting: state.compaction?.phase === "start",
      systemNotes: threadNotes(state.systemNotes),
      compact,
      send,
      answerAsk: (option: AskOption) => send(askAnswerText(option)),
      sendCommand,
      preface,
      setPreface,
      sendPreface,
      setRefreshNote,
      setOnceNote,
      stop,
      retract,
      lastAnswerId: lastMessage?.role === "assistant" ? lastMessage.id : null,
      retry,
      newSession,
      continueSession,
      openSession,
      retractedDraft,
      takeRetractedDraft,
      guardSwitch,
      sessionFile: state.session?.sessionFile ?? null,
      sessionId: state.session?.sessionId ?? null,
      sessionRole: state.session?.role ?? null,
      setModel,
      setThinkingLevel,
      dismissNotice,
    };
  }, [
    state,
    openedHistory,
    compact,
    send,
    sendCommand,
    preface,
    setPreface,
    sendPreface,
    setRefreshNote,
    setOnceNote,
    stop,
    retract,
    retractedDraft,
    takeRetractedDraft,
    newSession,
    continueSession,
    openSession,
    guardSwitch,
    setModel,
    setThinkingLevel,
    dismissNotice,
  ]);
}
