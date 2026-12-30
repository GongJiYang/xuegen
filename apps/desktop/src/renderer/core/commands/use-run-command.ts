/**
 * The `/`-command dispatcher's effectful half.
 *
 * `commandEffect` (pure, tested in `run-command.test.ts`) resolves the picked
 * command to an effect; this hook routes that effect to the right action —
 * the wiring that used to sit inline in `App`.
 */

import { useCallback } from "react";
import { isCanvasCardsSession } from "../chat/cards-session.js";
import type { useChat } from "../chat/useChat.js";
import type { SlashCommand } from "./commands.js";
import { commandEffect } from "./run-command.js";
import type { useSlash } from "./use-slash.js";

export interface RunCommandInput {
  slash: ReturnType<typeof useSlash>;
  controller: ReturnType<typeof useChat>;
}

export function useRunCommand(input: RunCommandInput): (command: SlashCommand) => void {
  const { slash, controller } = input;
  return useCallback(
    (command: SlashCommand) => {
      slash.update("");
      slash.close();
      const effect = commandEffect(command.command, isCanvasCardsSession(controller.messages));
      switch (effect.kind) {
        case "prompt":
          // A `/` command's own text is the whole instruction: send it without the
          // session style prefix (B9).
          return controller.sendCommand(effect.text);
        case "insert":
          // The composer inserts a `/skill:` command into its own field.
          return;
        default:
          return;
      }
    },
    [slash, controller],
  );
}
