import type { ReactElement } from "react";
import {
  Content as DropdownMenuContent,
  Item as DropdownMenuItem,
  Portal as DropdownMenuPortal,
  Root as DropdownMenu,
  Separator as DropdownMenuSeparator,
  Trigger as DropdownMenuTrigger,
} from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
import { CANVAS_TYPES, type CanvasType } from "@shared/canvas-types.js";
import { navStrings } from "../../core/nav/strings.js";
import { IconAreas, IconPlus } from "./side-icons.js";

export function SidebarNewMenu({
  onPick,
  onPickArea,
  triggerLabel,
  triggerClassName,
  onOpenChange,
}: {
  onPick(type: CanvasType): void;
  onPickArea?: (() => void) | undefined;
  triggerLabel?: string | undefined;
  triggerClassName?: string | undefined;
  onOpenChange?(open: boolean): void;
}): ReactElement {
  const label = triggerLabel ?? navStrings.create;
  return (
    <DropdownMenu modal={false} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button type="button" className={triggerClassName ?? "bear-side-new"} aria-label={label} title={label}>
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
          {onPickArea !== undefined && (
            <>
              <DropdownMenuSeparator className="bear-menu-sep" />
              <DropdownMenuItem onSelect={onPickArea}>
                <span className="bear-side-new-item">
                  <span className="bear-side-new-name"><IconAreas size={14} />{navStrings.newArea}</span>
                  <small className="bear-side-new-desc">{navStrings.newAreaDesc}</small>
                </span>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  );
}
