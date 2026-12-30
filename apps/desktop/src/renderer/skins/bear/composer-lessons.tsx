import {
  Content as DropdownMenuContent,
  Item as DropdownMenuItem,
  Portal as DropdownMenuPortal,
  Root as DropdownMenu,
  Trigger as DropdownMenuTrigger,
} from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
import type { ComposerProps } from "../contract.js";
import { compactStrings } from "../../core/course-compact/strings.js";
import { endStrings } from "../../core/chat/end-strings.js";
import { useStudyRouteView } from "./study-route.js";

const AHEAD_LABEL = compactStrings.ahead("").split(" ")[0] ?? "";

export function LessonChips({ actions, streaming, disabled }: { actions: ComposerProps["lessonActions"]; streaming: boolean; disabled?: boolean }) {
  const studyRoute = useStudyRouteView();
  const runAction = (action: ComposerProps["lessonActions"][number]): void => {
    if (action.ahead !== undefined && studyRoute?.study(action.ahead.slug, action.ahead.id) === true) return;
    action.run();
  };
  return (
    <span className="bear-clessons">
      {actions.map((action) => {
        const hover = { title: action.hint };
        const className = action.label.startsWith(AHEAD_LABEL) ? "bear-chip bear-chip--accent bear-clesson is-go" : "bear-chip bear-clesson";
        return action.options.length > 0 ? (
          <span key={action.label} className="bear-csplit bear-chip-group">
            <button type="button" className={`${className} is-main`} disabled={streaming || disabled === true} onClick={() => { if (disabled !== true) runAction(action); }} {...hover}>
              {action.label}
            </button>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger
                className={`${className} is-more`}
                aria-label={endStrings.more(action.label)}
                disabled={streaming || disabled === true}
                {...hover}
              >
                ▾
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent className="bear-menu" align="start" sideOffset={4}>
                  {action.options.map((option) => (
                    <DropdownMenuItem key={option.label} onSelect={option.run}>
                      {option.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenu>
          </span>
        ) : (
          <button key={action.label} type="button" className={className} disabled={streaming || disabled === true} onClick={() => { if (disabled !== true) runAction(action); }} {...hover}>
            {action.label}
          </button>
        );
      })}
    </span>
  );
}
