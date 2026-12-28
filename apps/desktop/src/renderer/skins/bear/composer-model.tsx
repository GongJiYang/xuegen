/**
 * The composer's model chip: the current model's name on the right of the input
 * row, opening a menu that switches the session model. It reads the list from a
 * context the shell provides, so the composer itself stays unaware of models.
 */

import { Fragment, createContext, useContext, useEffect, useRef, useState, type ReactElement } from "react";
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
import type { KeysOverview } from "@shared/model-sources.js";
import type { ModelInfo } from "@shared/protocol.js";
import { data } from "../../core/client.js";
import { sourceLabels, unreachableIds } from "../../core/keys/view.js";
import { keysStrings } from "../../core/keys/strings.js";
import { groupModels } from "../../core/settings/model-groups.js";
import { strings } from "../../core/strings.js";

export interface ComposerModel {
  models: ModelInfo[];
  current: ModelInfo | null;
  onSelect(provider: string, id: string): void;
  onManage?: () => void;
  menuRequest: number;
  requestMenu(): void;
  handledMenuRequest?: number;
  onMenuRequestHandled?(request: number): void;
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
  const request = model?.menuRequest ?? 0;
  const [openLocal, setOpenLocal] = useState(false);
  const [handledLocal, setHandledLocal] = useState(0);
  const handled = Math.max(model?.handledMenuRequest ?? 0, handledLocal);
  const pending = request > handled;
  const open = openLocal || pending;
  const onOpenChange = (next: boolean): void => {
    if (next) {
      setOpenLocal(true);
      return;
    }
    setOpenLocal(false);
    if (!pending) return;
    setHandledLocal((previous) => (request > previous ? request : previous));
    model?.onMenuRequestHandled?.(request);
  };
  const [sources, setSources] = useState<KeysOverview | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    void data({ kind: "keys.overview" }).then((result) => {
      if (result.ok && alive.current) setSources(result.data);
    });
  }, [open]);
  if (model === null) return null;
  const { models, current, onSelect, onManage } = model;
  const groups = groupModels(models, current, sourceLabels(sources), unreachableIds(sources));
  const showHeadings = groups.length > 1 || groups.some((group) => group.down);
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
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
                  {showHeadings ? (
                    <DropdownMenuLabel
                      className="bear-menu-label"
                      data-down={group.down ? "true" : undefined}
                    >
                      {group.label}
                    </DropdownMenuLabel>
                  ) : null}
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
          {onManage !== undefined ? (
            <>
              <DropdownMenuSeparator className="bear-menu-sep" />
              <DropdownMenuItem className="bear-menu-item--accent" onSelect={() => onManage()}>
                <Check on={false} />
                {keysStrings.menuManage}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  );
}
