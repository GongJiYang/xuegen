/**
 * Bear tool dock — a standalone row of text labels (今天 plus the five tools).
 *
 * A 1px `--ink` underline marks the active entry. Only the gallery and the
 * contract test render it now: the Shell drawer shows one tool at a time and
 * no longer renders a label row, and the slot never depends on a Tabs context.
 */

import type { ToolDockProps } from "../contract.js";
import { strings } from "../../core/strings.js";

export function ToolDock({ tools, active, onOpen, todayActive, onOpenToday }: ToolDockProps) {
  return (
    <nav className="bear-dock" aria-label={strings.tools.dockLabel} title={strings.tools.switchHint}>
      <button type="button" aria-current={todayActive ? "true" : undefined} onClick={onOpenToday}>
        {strings.today.title}
      </button>
      {tools.map((tool) => (
        <button
          key={tool.id}
          type="button"
          aria-current={active === tool.id ? "true" : undefined}
          onClick={() => onOpen(tool.id)}
        >
          {tool.name}
        </button>
      ))}
    </nav>
  );
}
