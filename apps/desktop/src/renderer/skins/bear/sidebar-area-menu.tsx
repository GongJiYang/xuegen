import type { ReactElement } from "react";
import {
  Content as DropdownMenuContent,
  Item as DropdownMenuItem,
  Portal as DropdownMenuPortal,
  Root as DropdownMenu,
  Separator as DropdownMenuSeparator,
  Trigger as DropdownMenuTrigger,
} from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
import type { SidebarArea } from "@shared/sidebar-layout.js";
import { navStrings } from "../../core/nav/strings.js";

export function SidebarAreaMenu({
  area,
  first,
  last,
  onRename,
  onMoveUp,
  onMoveDown,
  onDelete,
  onOpenChange,
}: {
  area: SidebarArea;
  first: boolean;
  last: boolean;
  onRename(): void;
  onMoveUp(): void;
  onMoveDown(): void;
  onDelete(): void;
  onOpenChange?(open: boolean): void;
}): ReactElement {
  return (
    <DropdownMenu modal={false} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="bear-side-area-action"
          aria-label={navStrings.areaMore}
          title={area.name}
        >
          ⋯
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          transition={{ duration: 0 }}
          exitTransition={{ duration: 0 }}
          className="bear-menu bear-side-row-menu"
          align="end"
          sideOffset={4}
        >
          <DropdownMenuItem onSelect={onRename}>{navStrings.rename}</DropdownMenuItem>
          {!first && <DropdownMenuItem onSelect={onMoveUp}>{navStrings.moveAreaUp}</DropdownMenuItem>}
          {!last && <DropdownMenuItem onSelect={onMoveDown}>{navStrings.moveAreaDown}</DropdownMenuItem>}
          <DropdownMenuSeparator className="bear-menu-sep" />
          <DropdownMenuItem className="bear-menu-item bear-menu-item--danger" onSelect={onDelete}>
            {navStrings.areaDelete}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  );
}
