import type { ReactElement, ReactNode } from "react";
import { Root as DropdownRoot, Trigger as DropdownTrigger } from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
import { Root as ContextRoot, Trigger as ContextTrigger } from "@animate-ui/react/primitives/radix-ui/context-menu";
import type { SidebarArea } from "@shared/sidebar-layout.js";
import { navStrings } from "../../core/nav/strings.js";
import { useSidebarMenuOpen } from "./sidebar-menu-scope.js";
import { MenuContent, MenuItem, MenuSeparator } from "./sidebar-menu-kit.js";
import type { MenuKind } from "./sidebar-menu-kit.js";

export interface SidebarAreaMenuProps {
  area: SidebarArea;
  first: boolean;
  last: boolean;
  onRename(): void;
  onMoveUp(): void;
  onMoveDown(): void;
  onDelete(): void;
  onOpenChange?(open: boolean): void;
}

function AreaMenuBody({ kind, first, last, onRename, onMoveUp, onMoveDown, onDelete }: SidebarAreaMenuProps & { kind: MenuKind }): ReactElement {
  return (
    <>
      <MenuItem kind={kind} onSelect={onRename}>{navStrings.rename}</MenuItem>
      {!first && <MenuItem kind={kind} onSelect={onMoveUp}>{navStrings.moveAreaUp}</MenuItem>}
      {!last && <MenuItem kind={kind} onSelect={onMoveDown}>{navStrings.moveAreaDown}</MenuItem>}
      <MenuSeparator kind={kind} />
      <MenuItem kind={kind} className="bear-menu-item bear-menu-item--danger" onSelect={onDelete}>
        {navStrings.areaDelete}
      </MenuItem>
    </>
  );
}

export function SidebarAreaMenu({ onOpenChange, ...props }: SidebarAreaMenuProps): ReactElement {
  const menu = useSidebarMenuOpen(`area:${props.area.id}:more`);
  return (
    <DropdownRoot
      modal={false}
      open={menu.open}
      onOpenChange={(open) => {
        menu.onOpenChange(open);
        onOpenChange?.(open);
      }}
    >
      <DropdownTrigger asChild>
        <button type="button" className="bear-side-area-action" aria-label={navStrings.areaMore} title={props.area.name}>
          ⋯
        </button>
      </DropdownTrigger>
      <MenuContent kind="dropdown" className="bear-menu bear-side-row-menu">
        <AreaMenuBody kind="dropdown" {...props} />
      </MenuContent>
    </DropdownRoot>
  );
}

export function SidebarAreaContextMenu({
  children,
  onOpenChange,
  ...props
}: SidebarAreaMenuProps & { children: ReactNode; onOpenChange?(open: boolean): void }): ReactElement {
  const menu = useSidebarMenuOpen(`area:${props.area.id}:context`);
  return (
    <ContextRoot
      modal={false}
      open={menu.open}
      onOpenChange={(open) => {
        menu.onOpenChange(open);
        onOpenChange?.(open);
      }}
    >
      <ContextTrigger asChild>{children}</ContextTrigger>
      <MenuContent kind="context" className="bear-menu bear-side-row-menu">
        <AreaMenuBody kind="context" {...props} />
      </MenuContent>
    </ContextRoot>
  );
}
