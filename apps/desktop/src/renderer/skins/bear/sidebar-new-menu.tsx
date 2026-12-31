import type { ReactElement } from "react";
import {
  Content as DropdownMenuContent,
  Item as DropdownMenuItem,
  Portal as DropdownMenuPortal,
  Root as DropdownMenu,
  Trigger as DropdownMenuTrigger,
} from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
import { CANVAS_TYPES, type CanvasType } from "@shared/canvas-types.js";
import { navStrings } from "../../core/nav/strings.js";
import { IconPlus } from "./side-icons.js";

export function SidebarNewMenu({ onPick }: { onPick(type: CanvasType): void }): ReactElement {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" className="bear-side-new" aria-label={navStrings.create} title={navStrings.create}>
          <IconPlus size={14} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent transition={{ duration: 0 }} exitTransition={{ duration: 0 }} className="bear-menu bear-side-new-menu" align="start" sideOffset={4}>
          {CANVAS_TYPES.map((info) => (
            <DropdownMenuItem key={info.id} onSelect={() => onPick(info.id)}>
              <span className="bear-side-new-item">
                <span className="bear-side-new-name">{info.name}</span>
                <small className="bear-side-new-desc">{info.description}</small>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  );
}
