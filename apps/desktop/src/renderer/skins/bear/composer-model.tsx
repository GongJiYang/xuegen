/**
 * The composer's model chip: the current model's name on the right of the input
 * row, opening a menu that switches the session model. It reads the list from a
 * context the shell provides, so the composer itself stays unaware of models.
 */

import { Fragment, createContext, useContext, type ReactElement } from "react";
import {
  Content as DropdownMenuContent,
  Item as DropdownMenuItem,
  Label as DropdownMenuLabel,
  Portal as DropdownMenuPortal,
  RadioGroup as DropdownMenuRadioGroup,
  RadioItem as DropdownMenuRadioItem,
  Root as DropdownMenu,
  Separator as DropdownMenuSeparator,
  Trigger as DropdownMenuTrigger,
} from "@animate-ui/react/primitives/radix-ui/dropdown-menu";
import type { ModelInfo } from "@shared/protocol.js";
import { groupModels } from "../../core/settings/model-groups.js";
import { strings } from "../../core/strings.js";

export interface ComposerModel {
  models: ModelInfo[];
  current: ModelInfo | null;
  onSelect(provider: string, id: string): void;
}

export const ComposerModelContext = createContext<ComposerModel | null>(null);

/** A check column: `●` for the selected radio. */
function Check({ on }: { on: boolean }) {
  return (
    <span className="bear-check" aria-hidden="true">
      {on ? "●" : ""}
    </span>
  );
}

export function ModelChip(): ReactElement | null {
  const model = useContext(ComposerModelContext);
  if (model === null) return null;
  const { models, current, onSelect } = model;
  const groups = groupModels(models, current);
  const showHeadings = groups.length > 1;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        className="bear-cchip bear-cmodel"
        title={current?.name ?? strings.topBar.modelTitle}
      >
        {/* The chip is a flex box, so the ellipsis has to live on the name itself. */}
        <span className="bear-cmodel-name">{current?.name ?? strings.topBar.modelPlaceholder}</span>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent className="bear-menu" align="end" side="top" sideOffset={6}>
          {models.length === 0 ? (
            <DropdownMenuItem disabled>
              <Check on={false} />
              {strings.topBar.modelEmpty}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuRadioGroup
              value={current ? `${current.provider}::${current.id}` : ""}
              onValueChange={(value) => {
                const [provider, id] = value.split("::");
                if (provider && id) onSelect(provider, id);
              }}
            >
              {groups.map((group, groupIndex) => (
                <Fragment key={group.provider}>
                  {groupIndex > 0 ? <DropdownMenuSeparator className="bear-menu-sep" /> : null}
                  {showHeadings ? <DropdownMenuLabel className="bear-menu-label">{group.label}</DropdownMenuLabel> : null}
                  {group.models.map((entry) => (
                    <DropdownMenuRadioItem key={`${entry.provider}::${entry.id}`} value={`${entry.provider}::${entry.id}`}>
                      <Check on={current?.provider === entry.provider && current?.id === entry.id} />
                      {entry.name}
                    </DropdownMenuRadioItem>
                  ))}
                </Fragment>
              ))}
            </DropdownMenuRadioGroup>
          )}
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  );
}
