import { strings } from "../strings.js";

/** One-time notes 学根 receives; they are instructions, not the learner's words. */
const NOTES = [strings.chat.refreshNote, strings.chat.controlRefreshNote, strings.chat.undoneNote];

/**
 * Drop a leading one-time note from a displayed message.
 *
 * The note may sit at the very start (older messages) or right after a
 * `/skill:<name> ` command, where it is now put so Pi still expands the skill.
 */
export function stripLeadingNote(body: string): string {
  const leading = NOTES.find((note) => body.startsWith(note));
  if (leading) return body.slice(leading.length).trimStart();
  const skill = /^(\/skill:\S+\s+)/.exec(body);
  if (!skill?.[1]) return body;
  const after = body.slice(skill[1].length);
  const note = NOTES.find((candidate) => after.startsWith(candidate));
  if (!note) return body;
  const rest = after.slice(note.length).trimStart();
  return rest ? `${skill[1]}${rest}` : skill[1].trimEnd();
}
