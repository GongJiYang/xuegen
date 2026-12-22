import {
  Root as Popover,
  Content as PopoverContent,
  Portal as PopoverPortal,
  Trigger as PopoverTrigger,
} from "@animate-ui/react/primitives/radix-ui/popover";
import type { ContextUsageView } from "../contract.js";
import { strings } from "../../core/strings.js";

export function ContextButton({ contextUsage }: { contextUsage: ContextUsageView }) {
  const percent = contextUsage.percent === null ? null : Math.min(100, Math.max(0, contextUsage.percent));
  return (
    <Popover>
      <PopoverTrigger className="bear-btn bear-btn-ghost">{contextUsage.label}</PopoverTrigger>
      <PopoverPortal>
        <PopoverContent className="bear-pop bear-ctx-pop" align="end" sideOffset={6}>
          <p>{contextUsage.detail}</p>
          <div className="bear-progress">
            <div className="bear-progress-fill" style={{ width: `${percent ?? 0}%` }} />
          </div>
          <button type="button" className="bear-link bear-link--md" disabled={contextUsage.compacting} onClick={contextUsage.onCompact}>
            {strings.chat.compactNow}
          </button>
        </PopoverContent>
      </PopoverPortal>
    </Popover>
  );
}
