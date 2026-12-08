/**
 * Splits a legacy teaching-style prefix off a message for display.
 *
 * Older sessions stored user messages with a `[风格：X]` marker at the start.
 * The style is gone from the interface now, but those messages must still show
 * as a small tag rather than inline text, so the transcript keeps this reader.
 */

/**
 * Split a leading `[风格：X]` marker off a message.
 *
 * The agent echoes the user's message verbatim, so a legacy message sent with a
 * style prefix arrives back with it. The transcript shows the marker as a tag
 * rather than inline text, so the display body drops it: this returns the label
 * and the remaining text. A message without a marker returns an empty label and
 * its text unchanged.
 */
export function splitStyleTag(markdown: string): { styleTag: string | null; body: string } {
  // A `/skill:` message comes back expanded: the whole SKILL.md in a
  // `<skill name="…">…</skill>` block, then the user's request. Show it the way
  // the user typed it — `/skill:<name> request` — not the skill's full text.
  const skill = markdown.match(/^<skill name="([^"]+)"[^>]*>[\s\S]*?<\/skill>\s*([\s\S]*)$/);
  if (skill) {
    const inner = splitStyleTag(skill[2] ?? "");
    const body = inner.body.trim() ? `/skill:${skill[1]} ${inner.body.trim()}` : `/skill:${skill[1]}`;
    return { styleTag: inner.styleTag, body };
  }
  // The live echo is the text as sent: `/skill:<name> [风格：X] request`.
  const command = markdown.match(/^(\/skill:\S+)\s+\[风格[:：]\s*([^\]]*)\]\s*([\s\S]*)$/);
  if (command) {
    const label = command[2]?.trim() ?? "";
    const rest = command[3]?.trim() ?? "";
    return { styleTag: label || null, body: rest ? `${command[1]} ${rest}` : (command[1] ?? "") };
  }
  const match = markdown.match(/^\[风格[:：]\s*([^\]]*)\]\s*([\s\S]*)$/);
  if (!match) return { styleTag: null, body: markdown };
  const label = match[1]?.trim() ?? "";
  return { styleTag: label || null, body: match[2] ?? "" };
}
