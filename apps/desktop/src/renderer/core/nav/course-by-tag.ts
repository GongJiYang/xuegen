import type { SessionsView } from "../../skins/contract.js";
import { courseByTextName } from "./name-match.js";

export function coursesByTag(groups: SessionsView["groups"]): (tag: string) => string | null {
  return (tag) => courseByTextName(tag, { groups });
}
