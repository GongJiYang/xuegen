import { withPreface } from "./action-marker.js";

/** 一次性提示与前言放在用户这句话前面；以 /skill:<名> 开头时放到命令名之后，Pi 才会展开技能。 */
export function composeOutgoing(text: string, note: string | null, preface: string | null): string {
  const stated = preface !== null ? withPreface(preface, text) : text;
  const skill = /^(\/skill:\S+)(?:\s+([\s\S]*))?$/.exec(text);
  if (!skill?.[1]) {
    return note ? `${note} ${stated}` : stated;
  }
  const head = skill[1];
  const rest = skill[2] ?? "";
  const body = preface !== null ? withPreface(preface, rest) : rest;
  const tail = note ? `${note} ${body}` : body;
  // A bare command still carries the note/preface; only its empty rest is trimmed.
  return tail.trim() === "" ? head : `${head} ${tail}`.trimEnd();
}
