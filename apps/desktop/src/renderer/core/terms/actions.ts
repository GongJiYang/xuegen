/**
 * What the hover card's two buttons do.
 *
 * App provides this around the transcript: the skin's term popover never knows
 * how a concept page opens or which session a question goes to.
 */

import { createContext } from "react";
import type { TermInfo } from "./term-index.js";

export interface TermActions {
  /** Open the term's concept page in the wide reader. */
  openPage(info: TermInfo): void;
  /** Ask the current course's session `${term} 是什么？`. */
  ask(info: TermInfo): void;
}

export const TermActionsContext = createContext<TermActions | null>(null);
