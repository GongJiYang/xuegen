/**
 * One line per answered turn (first agent_start → agent_settled; retries and
 * queued follow-ups stay in the same record): who answered, which
 * skills and tools it used, tokens, time and how it ended. Never message text.
 * Pure: the caller passes the clock and writes the record (run-log-file.ts).
 */

import { parseSkillBlock, type AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { Usage } from "@earendil-works/pi-ai";

export interface RunTokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  total: number;
}

export interface RunRecord {
  /** ISO time the turn started. */
  start: string;
  durationMs: number;
  session: string;
  /** `control` / `course:<slug>` / `book:<slug>` / `domain:<subject>` / `free`. */
  role: string;
  /** `provider/id`, or "" when no model. */
  model: string;
  /** Assistant messages in the turn (= model calls). */
  llmCalls: number;
  tokens: RunTokens;
  /** Tool name → number of calls, in first-seen order. */
  tools: Record<string, number>;
  toolErrors: number;
  /** Skill names used: `/skill:x` blocks in user messages and SKILL.md files read. */
  skills: string[];
  retries: number;
  outcome: "ok" | "aborted" | "error";
  /** First 200 characters of the last error message; only when outcome is "error". */
  error?: string;
}

export interface RunState {
  active: boolean;
  startMs: number;
  llmCalls: number;
  tokens: RunTokens;
  tools: Record<string, number>;
  toolErrors: number;
  skills: string[];
  retries: number;
  lastStopReason: string;
  lastErrorMessage: string;
}

export function createRunState(): RunState {
  return {
    active: false,
    startMs: 0,
    llmCalls: 0,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    tools: {},
    toolErrors: 0,
    skills: [],
    retries: 0,
    lastStopReason: "",
    lastErrorMessage: "",
  };
}

export interface RunContext {
  session: string;
  role: string;
  model: string;
}

/** Fold one event; returns the finished record on agent_settled, else null. */
export function foldRunEvent(
  state: RunState,
  event: AgentSessionEvent,
  nowMs: number,
  context: RunContext,
): { state: RunState; record: RunRecord | null } {
  if (event.type === "agent_start") {
    // One answer can run several agent loops (auto-retry, queued follow-ups); only
    // agent_settled ends the record, so a later agent_start keeps counting.
    if (state.active) return { state, record: null };
    return { state: { ...createRunState(), active: true, startMs: nowMs }, record: null };
  }
  if (!state.active) return { state, record: null };

  switch (event.type) {
    case "agent_settled":
      return { state: createRunState(), record: buildRecord(state, event.aborted, nowMs, context) };
    case "message_start": {
      const message = event.message as { role?: string; content?: unknown };
      return message.role === "user" ? foldUserMessage(state, message.content) : { state, record: null };
    }
    case "message_end":
      return foldAssistantMessage(state, event.message);
    case "tool_execution_start":
      return foldToolStart(state, event.toolName, event.args);
    case "tool_execution_end":
      return event.isError ? { state: { ...state, toolErrors: state.toolErrors + 1 }, record: null } : { state, record: null };
    case "auto_retry_start":
      return { state: { ...state, retries: state.retries + 1 }, record: null };
    default:
      return { state, record: null };
  }
}

function foldUserMessage(state: RunState, content: unknown): { state: RunState; record: null } {
  const parsed = parseSkillBlock(textOf(content));
  if (parsed === null) return { state, record: null };
  return { state: { ...state, skills: addSkill(state.skills, parsed.name) }, record: null };
}

function foldAssistantMessage(state: RunState, message: { role: string }): { state: RunState; record: null } {
  if (message.role !== "assistant") return { state, record: null };
  const assistant = message as {
    usage?: Usage;
    stopReason?: string;
    errorMessage?: string;
  };
  const next: RunState = {
    ...state,
    llmCalls: state.llmCalls + 1,
    lastStopReason: assistant.stopReason ?? state.lastStopReason,
    lastErrorMessage: assistant.errorMessage ?? state.lastErrorMessage,
  };
  return { state: assistant.usage ? { ...next, tokens: addTokens(state.tokens, assistant.usage) } : next, record: null };
}

const SKILL_READ = /[/\\]skills[/\\]([^/\\]+)[/\\]SKILL\.md$/;
const SKILL_IN_BASH = /[/\\]skills[/\\]([^/\\\s"']+)[/\\]SKILL\.md/g;

function foldToolStart(state: RunState, toolName: string, args: unknown): { state: RunState; record: null } {
  const tools = { ...state.tools, [toolName]: (state.tools[toolName] ?? 0) + 1 };
  const skills = skillFromTool(state.skills, toolName, args);
  return { state: { ...state, tools, skills }, record: null };
}

function skillFromTool(skills: string[], toolName: string, args: unknown): string[] {
  if (toolName === "read") return skillFromRead(skills, args);
  if (toolName === "bash") return skillsFromBash(skills, args);
  return skills;
}

function skillFromRead(skills: string[], args: unknown): string[] {
  const path = (args as { path?: unknown } | null)?.path;
  if (typeof path !== "string") return skills;
  const match = SKILL_READ.exec(path);
  const name = match?.[1];
  return name === undefined ? skills : addSkill(skills, name);
}

/** A shell command can `cat` several SKILL.md files; record every one. */
function skillsFromBash(skills: string[], args: unknown): string[] {
  const command = (args as { command?: unknown } | null)?.command;
  if (typeof command !== "string") return skills;
  let next = skills;
  for (const match of command.matchAll(SKILL_IN_BASH)) {
    const name = match[1];
    if (name !== undefined) next = addSkill(next, name);
  }
  return next;
}

function addSkill(skills: string[], name: string): string[] {
  return skills.includes(name) ? skills : [...skills, name];
}

function addTokens(total: RunTokens, usage: Usage): RunTokens {
  return {
    input: total.input + usage.input,
    output: total.output + usage.output,
    cacheRead: total.cacheRead + usage.cacheRead,
    cacheWrite: total.cacheWrite + usage.cacheWrite,
    total: total.total + usage.totalTokens,
  };
}

export function finalizeRunRecord(
  state: RunState,
  aborted: boolean,
  nowMs: number,
  context: RunContext,
): RunRecord {
  return buildRecord(state, aborted, nowMs, context);
}

function buildRecord(state: RunState, aborted: boolean, nowMs: number, context: RunContext): RunRecord {
  const outcome = aborted ? "aborted" : state.lastStopReason === "error" ? "error" : "ok";
  return {
    start: new Date(state.startMs).toISOString(),
    durationMs: nowMs - state.startMs,
    session: context.session,
    role: context.role,
    model: context.model,
    llmCalls: state.llmCalls,
    tokens: { ...state.tokens },
    tools: { ...state.tools },
    toolErrors: state.toolErrors,
    skills: [...state.skills],
    retries: state.retries,
    outcome,
    ...(outcome === "error" ? { error: state.lastErrorMessage.slice(0, 200) } : {}),
  };
}

/** Text of a message's `content`: a plain string, or the joined `text` parts. */
function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const part of content) {
    if (
      typeof part === "object" &&
      part !== null &&
      (part as { type?: unknown }).type === "text" &&
      typeof (part as { text?: unknown }).text === "string"
    ) {
      parts.push((part as { text: string }).text);
    }
  }
  return parts.join("");
}
