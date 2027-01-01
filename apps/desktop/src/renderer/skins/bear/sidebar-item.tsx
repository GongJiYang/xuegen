import type { ReactElement, ReactNode } from "react";
import {
  Content as TooltipContent,
  Portal as TooltipPortal,
  Root as Tooltip,
  Trigger as TooltipTrigger,
} from "@animate-ui/react/primitives/radix-ui/tooltip";
import { askStrings } from "../../core/chat/ask-strings.js";

export function RailTip({ label, children, suppressed = false }: { label: string; children: ReactElement; suppressed?: boolean }): ReactElement {
  return (
    <Tooltip {...(suppressed ? { open: false } : {})}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipPortal>
        <TooltipContent
          className="bear-tip"
          side="right"
          sideOffset={8}
          transition={{ duration: 0 }}
          exitTransition={{ duration: 0 }}
        >
          {label}
        </TooltipContent>
      </TooltipPortal>
    </Tooltip>
  );
}

export function RailItem(props: {
  label: string;
  icon: ReactNode;
  active?: boolean;
  disabled?: boolean;
  badge?: { text: string; warn: boolean } | undefined;
  asking?: boolean;
  onClick?: (() => void) | undefined;
}): ReactElement {
  const { label, icon, active = false, disabled = false, badge, asking = false, onClick } = props;
  const parts = [label, badge?.text, asking ? askStrings.waitingTag : undefined].filter(
    (part): part is string => part !== undefined && part !== "",
  );
  const fullLabel = parts.join(" · ");
  const warn = !asking && badge?.warn === true;
  return (
    <RailTip label={fullLabel}>
      <button
        type="button"
        className={"bear-side-item bear-side-rail-item" + (active ? " is-on" : "")}
        aria-label={fullLabel}
        aria-current={active ? "page" : undefined}
        aria-disabled={disabled ? true : undefined}
        onClick={disabled ? undefined : onClick}
      >
        <span className="bear-side-glyph" aria-hidden="true">
          {icon}
          {(asking || warn) && (
            <span className="bear-side-rail-dot" data-warn={warn ? "true" : undefined} />
          )}
        </span>
      </button>
    </RailTip>
  );
}
