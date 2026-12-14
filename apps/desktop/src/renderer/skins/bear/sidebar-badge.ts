import type { PanelTile } from "../../core/board/panel.js";
import { strings } from "../../core/strings.js";

export function sidebarBadge(
  tiles: PanelTile[],
  key: PanelTile["key"],
  prefix = "",
): { text: string; warn: boolean } | undefined {
  const found = tiles.find((item) => item.key === key);
  if (found === undefined || found.value === "") return undefined;
  return { text: `${prefix}${found.value}${strings.panel.tileSuffix[key]}`, warn: found.warn };
}
