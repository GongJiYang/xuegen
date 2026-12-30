/**
 * What a `/` command does, expressed as data.
 *
 * The composer's menu entries are `SlashCommand`s; running one means sending a
 * prepared prompt or handing the text back to the composer (`/skill:*`, which
 * the user finishes themselves). Keeping the mapping pure lets the app shell
 * switch over the result instead of hard-coding command strings, and lets it be
 * tested.
 */

import type { ToolFocus } from "../../skins/contract.js";
import { strings } from "../strings.js";
import { withActionMarker } from "../chat/action-marker.js";
import { drawStrings } from "./draw-strings.js";

/** The effect of running a command. */
export type CommandEffect =
  | { kind: "prompt"; text: string }
  | { kind: "insert"; text: string }
  | { kind: "none" };

export type { ToolFocus };

/** Resolve a command string to its effect. */
export function commandEffect(command: string, cardsSession = false): CommandEffect {
  switch (command) {
    case "/制卡":
      // 说明 is 「把这次学到的内容起草成卡片」: it must ask 学根 to draft, not
      // merely open the cards window.
      return { kind: "prompt", text: withActionMarker(strings.cards.draftPrompt, "cards") };
    case "/总结":
      return { kind: "prompt", text: withActionMarker(strings.commands.summarizePrompt, "summary") };
    case "/收课":
      if (cardsSession) return { kind: "none" };
      return { kind: "prompt", text: withActionMarker(strings.commands.endTodayPrompt, "close") };
    case "/总结成文":
      return { kind: "prompt", text: withActionMarker(drawStrings.articlePrompt, "article") };
    default:
      if (command.startsWith("/画图 ")) {
        const type = command.slice("/画图 ".length).trim();
        return { kind: "prompt", text: withActionMarker(drawStrings.drawPrompt(type), "draw", { slug: null, title: type }) };
      }
      // A skill command is inserted so the user can add their own detail.
      if (command.startsWith("/skill:")) return { kind: "insert", text: `${command} ` };
      return { kind: "none" };
  }
}
