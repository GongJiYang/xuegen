/**
 * The composer's `/` menu: the built-in command table and the pure functions
 * that filter and drive it.
 *
 * Commands are grouped the way the design lists them (上课 / 技能). Built-in
 * commands are fixed; the 技能 group also carries one entry per enabled agent
 * skill (`/skill:<name>`). Filtering, selection movement, and grouping are pure
 * functions with tests; executing a command is left to the caller, which owns
 * the composer.
 */

import type { CommandInfo } from "@shared/protocol.js";
import { strings } from "../strings.js";
import { skillLabel } from "../board/skills-description.js";
import { DRAW_TYPES, drawStrings } from "./draw-strings.js";

/** The groups the menu shows, in order. */
export const COMMAND_GROUPS = ["上课", "画图", "技能"] as const;

export type CommandGroup = (typeof COMMAND_GROUPS)[number];

/** A single `/` menu entry. */
export interface SlashCommand {
  /** The literal command, e.g. `/总结` or `/skill:diagram`. */
  command: string;
  group: CommandGroup;
  /** One-line description shown beside the command. */
  description: string;
}

/** The built-in commands, in display order. */
export const BUILTIN_COMMANDS: SlashCommand[] = [
  { command: "/收课", group: "上课", description: strings.commands.endToday },
  { command: "/制卡", group: "上课", description: strings.commands.makeCards },
  { command: "/总结", group: "上课", description: strings.commands.summarize },
  { command: "/总结成文", group: "上课", description: drawStrings.article },
  ...DRAW_TYPES.map(
    (type): SlashCommand => ({
      command: `/画图 ${type}`,
      group: "画图",
      description: drawStrings.draw(type),
    }),
  ),
];

function writesToVault(entry: SlashCommand): boolean {
  return entry.command === "/总结成文" || entry.group === "画图";
}

/**
 * Build the full command list: built-ins plus one `/skill:<name>` per agent
 * command.
 *
 * `disabledSkills` filters the agent's list locally so turning a skill off
 * removes its `/skill:<name>` from the menu *immediately*, without waiting for
 * the agent to re-send its command list after the settings write.
 *
 * `inCourse` is false outside a course session (control, free chat): the 上课
 * group (总结 / 制卡 / 收课) only makes sense while a lesson is running, so it
 * is dropped from the menu there.
 *
 * `readOnly` is true in a session that may not write the vault (the read-only
 * 问 session): /总结成文 and the 画图 commands both end by saving into the
 * vault, so they are dropped rather than offered and then refused.
 */
export function allCommands(
  agentCommands: CommandInfo[],
  disabledSkills: readonly string[] = [],
  inCourse = true,
  readOnly = false,
  cardsSession = false,
  lessonDone = false,
): SlashCommand[] {
  const disabled = new Set(disabledSkills);
  const builtins = (inCourse
    ? BUILTIN_COMMANDS
    : BUILTIN_COMMANDS.filter((entry) => entry.group !== "上课" || entry.command === "/总结成文")
  )
    .filter((entry) => !(cardsSession || lessonDone) || entry.command !== "/收课")
    .filter((entry) => !readOnly || !writesToVault(entry));
  const skillCommands: SlashCommand[] = agentCommands
    .filter((entry) => !disabled.has(entry.name))
    .map((entry) => ({
      command: `/skill:${entry.name}`,
      group: "技能" as const,
      description: (() => {
        const label = skillLabel(entry.name, entry.description || strings.commands.skillFallback);
        return `${label.title} · ${label.line}`;
      })(),
    }));
  return [...builtins, ...skillCommands];
}

/**
 * The empty-query list: built-ins when present, otherwise the skill commands.
 *
 * Outside a course session there are no built-ins, so returning the filtered
 * non-skill list would leave the `/` menu empty; the skills are the useful list
 * there.
 */
function emptyQueryList(commands: SlashCommand[]): SlashCommand[] {
  const builtins = commands.filter((entry) => entry.group !== "技能");
  return builtins.length > 0 ? builtins : commands;
}

/**
 * Filter commands by a query (the text typed after `/`).
 *
 * An empty query returns the built-in commands when there are any; outside a
 * course session there are none, so it falls back to the 技能 group instead of
 * an empty menu. A non-empty query matches when it appears in the command, the
 * description, or the group (case-insensitive), so typing "制卡" surfaces it and
 * typing "skill" surfaces every skill.
 */
export function filterCommands(commands: SlashCommand[], query: string): SlashCommand[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return emptyQueryList(commands);
  return commands.filter(
    (entry) =>
      entry.command.toLowerCase().includes(needle) ||
      entry.description.toLowerCase().includes(needle) ||
      entry.group.toLowerCase().includes(needle),
  );
}

/** The needle a command's own name (without the leading `/`) is compared to. */
function commandName(entry: SlashCommand): string {
  return entry.command.replace(/^\//, "").toLowerCase();
}

/**
 * Rank one command against a query, or `null` when it does not match.
 *
 * Lower is better. The order matters because the highlighted item is what Enter
 * runs: an exact name beats a name prefix, which beats a name substring, which
 * beats a description/group hit. Without this, typing `/进度` would run
 * 「/总控」 (whose description contains 进度 and comes first in the table).
 */
function rankCommand(entry: SlashCommand, needle: string): number | null {
  const name = commandName(entry);
  if (name === needle) return 0;
  if (name.startsWith(needle)) return 1;
  if (name.includes(needle)) return 2;
  if (
    entry.description.toLowerCase().includes(needle) ||
    entry.group.toLowerCase().includes(needle)
  ) {
    return 3;
  }
  return null;
}

/**
 * Filter and order commands for a query.
 *
 * Matches are ranked by how the query addresses the command: an exact name
 * match first, then a name prefix, then a name substring, then a description or
 * group hit. Ties keep the table order, so the result is stable. An empty
 * query lists the built-ins when there are any, otherwise the 技能 group.
 */
export function rankCommands(commands: SlashCommand[], query: string): SlashCommand[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return emptyQueryList(commands);
  const ranked: { entry: SlashCommand; rank: number; index: number }[] = [];
  commands.forEach((entry, index) => {
    const rank = rankCommand(entry, needle);
    if (rank !== null) ranked.push({ entry, rank, index });
  });
  ranked.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.index - b.index));
  return ranked.map((item) => item.entry);
}

/** Move the selection by `delta`, wrapping around the list bounds. */
export function moveSelection(index: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return ((index + delta) % length + length) % length;
}

/** One rendered group: its name and the commands under it. */
export interface SlashGroup {
  group: CommandGroup;
  commands: SlashCommand[];
}

/**
 * Group a filtered command list for display.
 *
 * The output follows {@link COMMAND_GROUPS} order regardless of the input order,
 * so a filtered list keeps the menu's stable group order; empty groups are
 * dropped.
 */
export function groupCommands(commands: SlashCommand[]): SlashGroup[] {
  return COMMAND_GROUPS.map((group) => ({
    group,
    commands: commands.filter((entry) => entry.group === group),
  })).filter((entry) => entry.commands.length > 0);
}

/** True when the composer text should open the `/` menu. */
export function opensSlashMenu(text: string): boolean {
  return text.startsWith("/");
}

/**
 * The leading slash command in a composer text, or null.
 *
 * Only the first token is considered: a skill entry like `/skill:diagram 画一下`
 * is still the `/skill:diagram` command, and the rest is the user's own detail.
 */
export function slashToken(text: string): string | null {
  const match = /^(\/\S+)/.exec(text.trim());
  return match?.[1] ?? null;
}

/**
 * Whether a composer text is a slash command the menu does not know.
 *
 * A `/skill:<name>` entry is always allowed (the user finishes it themselves),
 * even before the agent has reported its command list; every other `/xxx` must
 * match a built-in. This is what stops an unknown `/新会话节` from being sent to
 * the model as ordinary prose.
 */
export function isUnknownCommand(text: string, commands: SlashCommand[]): boolean {
  const token = slashToken(text);
  if (token === null) return false;
  // A `/skill:<name>` entry is the user's to finish; never treat it as unknown.
  if (token.startsWith("/skill:")) return false;
  return !commands.some((entry) => entry.command === token || entry.command.startsWith(`${token} `));
}
