import type { ReactElement, ReactNode } from "react";
import {
  Content as DropdownContent,
  Item as DropdownItem,
  Portal as DropdownPortal,
  Separator as DropdownSeparator,
  Sub as DropdownSub,
  SubContent as DropdownSubContent,
  SubTrigger as DropdownSubTrigger,
} from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
import {
  Content as ContextContent,
  Item as ContextItem,
  Portal as ContextPortal,
  Separator as ContextSeparator,
  Sub as ContextSub,
  SubContent as ContextSubContent,
  SubTrigger as ContextSubTrigger,
} from "@animate-ui/react/primitives/radix-ui/context-menu";

export type MenuKind = "dropdown" | "context";

export function MenuItem({
  kind,
  className,
  dataCurrent,
  onSelect,
  children,
}: {
  kind: MenuKind;
  className?: string;
  dataCurrent?: boolean;
  onSelect(): void;
  children: ReactNode;
}): ReactElement {
  if (kind === "dropdown") {
    return (
      <DropdownItem className={className} data-current={dataCurrent ? "true" : undefined} onSelect={onSelect}>
        {children}
      </DropdownItem>
    );
  }
  return (
    <ContextItem className={className} data-current={dataCurrent ? "true" : undefined} onSelect={onSelect}>
      {children}
    </ContextItem>
  );
}

export function MenuSeparator({ kind }: { kind: MenuKind }): ReactElement {
  return kind === "dropdown" ? (
    <DropdownSeparator className="bear-menu-sep" />
  ) : (
    <ContextSeparator className="bear-menu-sep" />
  );
}

export function MenuSub({ kind, children }: { kind: MenuKind; children: ReactNode }): ReactElement {
  return kind === "dropdown" ? <DropdownSub>{children}</DropdownSub> : <ContextSub>{children}</ContextSub>;
}

export function MenuSubTrigger({ kind, children }: { kind: MenuKind; children: ReactNode }): ReactElement {
  return kind === "dropdown" ? (
    <DropdownSubTrigger className="bear-subtrigger">{children}</DropdownSubTrigger>
  ) : (
    <ContextSubTrigger className="bear-subtrigger">{children}</ContextSubTrigger>
  );
}

export function MenuSubContent({
  kind,
  className,
  children,
}: {
  kind: MenuKind;
  className: string;
  children: ReactNode;
}): ReactElement {
  if (kind === "dropdown") {
    return (
      <DropdownPortal>
        <DropdownSubContent
          transition={{ duration: 0 }}
          exitTransition={{ duration: 0 }}
          className={className}
          sideOffset={4}
        >
          {children}
        </DropdownSubContent>
      </DropdownPortal>
    );
  }
  return (
    <ContextPortal>
      <ContextSubContent
        transition={{ duration: 0 }}
        exitTransition={{ duration: 0 }}
        className={className}
        sideOffset={4}
      >
        {children}
      </ContextSubContent>
    </ContextPortal>
  );
}

export function MenuContent({
  kind,
  className,
  children,
}: {
  kind: MenuKind;
  className: string;
  children: ReactNode;
}): ReactElement {
  if (kind === "dropdown") {
    return (
      <DropdownPortal>
        <DropdownContent
          transition={{ duration: 0 }}
          exitTransition={{ duration: 0 }}
          className={className}
          align="end"
          sideOffset={4}
        >
          {children}
        </DropdownContent>
      </DropdownPortal>
    );
  }
  return (
    <ContextPortal>
      <ContextContent
        transition={{ duration: 0 }}
        exitTransition={{ duration: 0 }}
        className={className}
      >
        {children}
      </ContextContent>
    </ContextPortal>
  );
}

export { DropdownRoot, DropdownTrigger, ContextRoot, ContextTrigger } from "./sidebar-menu-kit-roots.js";
