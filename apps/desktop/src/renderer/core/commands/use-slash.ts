/**
 * Composer `/` command state.
 *
 * Owns the open/closed state, the current query (the text after `/`), the
 * highlighted index, and the filtered/grouped lists, so the composer is a plain
 * view over this hook. All the list logic is the pure `commands.ts`; this only
 * holds the transient selection.
 */

import { useCallback, useMemo, useState } from "react";
import type { ChatMessage, CommandInfo } from "@shared/protocol.js";
import { isCanvasCardsSession } from "../chat/cards-session.js";
import {
  allCommands,
  groupCommands,
  moveSelection,
  opensSlashMenu,
  rankCommands,
  type SlashCommand,
} from "./commands.js";

export interface SlashState {
  open: boolean;
  commands: SlashCommand[];
  groups: ReturnType<typeof groupCommands>;
  selected: number;
  /** Recompute the menu for the composer's current text. */
  update(text: string): void;
  select(index: number): void;
  move(delta: number): void;
  close(): void;
}

/**
 * @param agentCommands The `/skill:<name>` entries the agent reports.
 * @param disabledSkills Skills the user turned off; filtered out locally so the
 *   menu updates in step with the checkbox, not only after the agent re-sends
 *   its command list.
 * @param inCourse False outside a course session: the 上课 group is hidden.
 * @param readOnly True in a session that may not write the vault: the commands
 *   that save into it (/总结成文, /画图…) are hidden.
 */
export function useSlash(
  agentCommands: CommandInfo[],
  disabledSkills: readonly string[] = [],
  inCourse = true,
  readOnly = false,
  messages: readonly ChatMessage[] = [],
  lessonDone = false,
): SlashState {
  const cardsSession = isCanvasCardsSession(messages);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  const all = useMemo(
    () => allCommands(agentCommands, disabledSkills, inCourse, readOnly, cardsSession, lessonDone),
    [agentCommands, disabledSkills, inCourse, readOnly, cardsSession, lessonDone],
  );
  const commands = useMemo(() => rankCommands(all, query), [all, query]);
  const groups = useMemo(() => groupCommands(commands), [commands]);

  const update = useCallback(
    (text: string) => {
      if (!opensSlashMenu(text)) {
        setOpen(false);
        setQuery("");
        setSelected(0);
        return;
      }
      setOpen(true);
      setQuery(text.slice(1).trim());
      setSelected(0);
    },
    [],
  );

  const close = useCallback(() => setOpen(false), []);

  const move = useCallback(
    (delta: number) => setSelected((current) => moveSelection(current, delta, commands.length)),
    [commands.length],
  );

  return { open, commands, groups, selected, update, select: setSelected, move, close };
}
